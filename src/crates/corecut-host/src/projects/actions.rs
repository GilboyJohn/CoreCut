// SPDX-License-Identifier: AGPL-3.0-or-later
//! Actions on *closed* projects, run away from the window. A copy owns its
//! manifest and edit, never another copy of the source footage or a cache.

use super::*;
use crate::lock::ProjectLock;
use corecut_doc::{Origin, file};
use std::fs;
use std::io::ErrorKind;

fn local_file(path: &Path) -> Result<bool, String> {
    match fs::symlink_metadata(path) {
        Ok(_) if preview_metadata(path)?.is_some_and(|meta| meta.is_file()) => Ok(true),
        Ok(_) => Err("Choose a regular, unlinked project file.".into()),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e.to_string()),
    }
}

fn selected(config: &Path, path: &str) -> Result<ProjectInfo, String> {
    read_recents(config)
        .into_iter()
        .find(|r| r.path == path)
        .ok_or_else(|| "The project is no longer in the Library.".into())
}

fn lock_selected(config: &Path, root: &Path, path: &str) -> Result<ProjectLock, String> {
    selected(config, path)?;
    if !root.is_absolute()
        || !preview_metadata(root)?.is_some_and(|m| m.is_dir())
        || !local_file(&manifest_path(root))?
    {
        return Err("Reconnect the original project folder and try again.".into());
    }
    local_file(&root.join(crate::lock::FILE))?;
    let lock = ProjectLock::for_library(root).map_err(|e| e.to_string())?;
    let edit = crate::session::document_path(root);
    local_file(&edit)?;
    if corecut_doc::save::pending(&edit).is_some() {
        return Err("Open and save this project to finish its pending save first.".into());
    }
    Ok(lock)
}

fn with_name(original: &[u8], name: &str) -> Result<Vec<u8>, String> {
    let mut data: serde_json::Value =
        serde_json::from_slice(original).map_err(|e| e.to_string())?;
    let field = data
        .get_mut("name")
        .filter(|n| n.is_string())
        .ok_or("This project has no valid name.")?;
    *field = serde_json::Value::String(name.into());
    serde_json::to_vec_pretty(&data).map_err(|e| e.to_string())
}

/// Change the display name in place. Leave absolute media references,
/// folder-scoped settings, the edit itself and other manifest fields alone.
pub fn rename_recent(config: &Path, path: &str, name: &str) -> Result<ProjectInfo, String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 128 || name.chars().any(char::is_control) {
        return Err("Use a project name of 1 to 128 characters on one line.".into());
    }
    let root = Path::new(path);
    let _project = lock_selected(config, root, path)?;
    let mut project = open(path)?;
    let manifest = manifest_path(root);
    let original = fs::read(&manifest).map_err(|e| e.to_string())?;
    let renamed = with_name(&original, name)?;
    let _library = recents_lock(config);
    if _library._file.is_none() {
        return Err("Could not lock the Library.".into());
    }
    let mut entries = read_recents(config);
    let entry = entries
        .iter_mut()
        .find(|r| r.path == path)
        .ok_or("The project is no longer in the Library.")?;
    if entry.name != project.name {
        return Err("This project changed. Reopen it before renaming.".into());
    }
    project.opened_at = entry.opened_at;
    project.name = name.into();
    *entry = project.clone();
    replace_whole(&manifest, &renamed)?;
    if let Err(error) = write_recents(config, &entries) {
        replace_whole(&manifest, &original)?;
        return Err(error);
    }
    Ok(project)
}

// Absolute links need no re-encoding. Resolve relative media and imported
// fonts against the ORIGINAL folder, never against the new sibling.
fn independent_edit(root: &Path, bytes: Vec<u8>) -> Result<Vec<u8>, String> {
    let opened = file::read(&bytes).map_err(|e| e.to_string())?;
    let doc = opened.document;
    if !opened.notes.is_empty() || !doc.held.is_empty() {
        return Err("Open and repair this project before duplicating it.".into());
    }
    let relative = |s: &str| !s.is_empty() && !Path::new(s).is_absolute();
    if !doc.media.iter().any(|(_, m)| relative(&m.path))
        && !doc.fonts.iter().any(|f| relative(&f.path))
    {
        return Ok(bytes);
    }
    let resolve = |s: &str| -> Result<String, String> {
        let path = Path::new(s);
        if path.has_root()
            || path
                .components()
                .any(|c| matches!(c, std::path::Component::Prefix(_)))
        {
            return Err("Relink the drive-relative media path before duplicating.".into());
        }
        root.join(path)
            .into_os_string()
            .into_string()
            .map_err(|_| "Invalid source path.".into())
    };
    let mut edit = doc.begin("Duplicate project", Origin(0));
    for (id, m) in doc.media.iter() {
        if relative(&m.path) {
            let path = resolve(&m.path)?;
            edit.media
                .update(id, |item| item.path = path)
                .map_err(|e| e.to_string())?;
        }
    }
    let mut fonts = edit.fonts.clone();
    for font in fonts.iter_mut() {
        if relative(&font.path) {
            font.path = resolve(&font.path)?;
        }
    }
    edit.fonts = fonts;
    let copy = edit.commit().map_err(|e| e.to_string())?.into_document();
    Ok(file::write(&copy).into_bytes())
}

/// Reserve a new sibling atomically. Never overwrite an existing folder,
/// recursively copy unrelated files or publish a manifest before its edit.
pub fn duplicate_recent(config: &Path, path: &str) -> Result<ProjectInfo, String> {
    let root = Path::new(path);
    let _project = lock_selected(config, root, path)?;
    let source = open(path)?;
    let manifest = fs::read(manifest_path(root)).map_err(|e| e.to_string())?;
    let parent = root
        .parent()
        .ok_or("Choose a project with a parent folder.")?;
    let doc = crate::session::document_path(root);
    let edit = if local_file(&doc)? {
        Some(independent_edit(
            root,
            fs::read(doc).map_err(|e| e.to_string())?,
        )?)
    } else if is_settings_only(&serde_json::from_slice(&manifest).map_err(|e| e.to_string())?) {
        None
    } else {
        return Err("Open and save this older project before duplicating it.".into());
    };
    let _library = recents_lock(config);
    if _library._file.is_none() {
        return Err("Could not lock the Library.".into());
    }
    let mut entries = read_recents(config);
    if entries.len() >= MAX_RECENTS {
        return Err("Library is full. Remove a shortcut first.".into());
    }
    if !entries.iter().any(|item| item.path == path) {
        return Err("The project is no longer in the Library.".into());
    }
    let base: String = source.name.trim().chars().take(110).collect();
    for n in 1..=10_000 {
        let name = if n == 1 {
            format!("{base} - Copy")
        } else {
            format!("{base} - Copy {n}")
        };
        let folder = parent.join(folder_name(&name));
        let new_path = folder.to_str().ok_or("Invalid destination folder.")?;
        if entries.iter().any(|entry| same_path(&entry.path, new_path)) {
            continue;
        }
        let contents = with_name(&manifest, &name)?;
        match fs::create_dir(&folder) {
            Ok(()) => (),
            Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
        let mut owned = Vec::new();
        let result = (|| -> Result<ProjectInfo, String> {
            let mut write = |file: PathBuf, data: &[u8]| -> Result<(), String> {
                let mut f = fs::File::create_new(&file).map_err(|e| e.to_string())?;
                owned.push(file);
                f.write_all(data)
                    .and_then(|()| f.sync_all())
                    .map_err(|e| e.to_string())
            };
            if let Some(bytes) = &edit {
                write(crate::session::document_path(&folder), bytes)?;
            }
            write(folder.join(MANIFEST), &contents)?;
            let copy = open(new_path)?;
            entries.insert(0, copy.clone());
            write_recents(config, &entries)?;
            Ok(copy)
        })();
        if result.is_err() {
            for path in owned.iter().rev() {
                let _ = fs::remove_file(path);
            }
            let _ = fs::remove_dir(&folder);
        }
        return result;
    }
    Err("Choose a shorter or more distinctive project name.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn project() -> (tempfile::TempDir, PathBuf, ProjectInfo) {
        let dir = tempfile::tempdir().unwrap();
        let cfg = dir.path().join("config");
        let project = create(
            dir.path().to_str().unwrap(),
            "Sketch",
            1280,
            720,
            25,
            1,
            [0, 0, 0, 255],
        )
        .unwrap();
        remember(&cfg, &project).unwrap();
        (dir, cfg, project)
    }

    #[test]
    fn rename_updates_recents_and_reopen_preserving_fields_and_folder() {
        let (_dir, cfg, p) = project();
        let manifest = manifest_path(Path::new(&p.path));
        let mut before: serde_json::Value =
            serde_json::from_slice(&fs::read(&manifest).unwrap()).unwrap();
        before["foreign"] = serde_json::json!({"test":47});
        fs::write(&manifest, serde_json::to_vec(&before).unwrap()).unwrap();
        for bad in ["   ", "A\nB", &"x".repeat(129)] {
            assert!(rename_recent(&cfg, &p.path, bad).is_err());
        }
        let next = rename_recent(&cfg, &p.path, "  夜の海 🎬  ").unwrap();
        assert_eq!(next.path, p.path);
        assert_eq!(open(&p.path).unwrap().name, "夜の海 🎬");
        assert_eq!(recents(&cfg)[0].info.name, next.name);
        before["name"] = next.name.into();
        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&fs::read(&manifest).unwrap()).unwrap(),
            before
        );
    }

    #[test]
    fn duplicate_creates_unique_edit_and_never_copies_unrelated_files() {
        use corecut_doc::model::{Media, MediaKind, Size};
        let (dir, cfg, p) = project();
        let original = Path::new(&p.path);
        let protected = dir.path().join("Sketch - Copy");
        fs::create_dir(&protected).unwrap();
        fs::write(protected.join("unrelated.txt"), b"keep").unwrap();
        fs::write(original.join("input.png"), b"sample").unwrap();
        fs::write(original.join("private.txt"), b"private").unwrap();
        let mut doc = crate::test_doc::Doc::new();
        doc.media(Media {
            path: "input.png".into(),
            name: "still".into(),
            kind: MediaKind::Image,
            size: Size::new(16, 9),
            ..Media::default()
        });
        let source = crate::session::document_path(original);
        corecut_doc::save::save_document(&source, &doc.0).unwrap();
        let original_bytes = fs::read(&source).unwrap();
        for suffix in [2, 3] {
            let copy = duplicate_recent(&cfg, &p.path).unwrap();
            assert_eq!(copy.name, format!("Sketch - Copy {suffix}"));
            let root = Path::new(&copy.path);
            assert!(!root.join("private.txt").exists());
            assert!(!root.join("input.png").exists());
            let doc = crate::session::read_document(root).unwrap().unwrap();
            assert_eq!(
                Path::new(&doc.media.iter().next().unwrap().1.path),
                original.join("input.png")
            );
            fs::write(crate::session::document_path(root), b"independent").unwrap();
            assert_eq!(fs::read(&source).unwrap(), original_bytes);
        }
        assert_eq!(recents(&cfg).len(), 3);
        assert_eq!(fs::read(protected.join("unrelated.txt")).unwrap(), b"keep");
    }

    #[test]
    fn pending_locked_missing_or_unlisted_projects_never_mutate() {
        let (_dir, cfg, p) = project();
        let root = Path::new(&p.path);
        let lock = ProjectLock::acquire(root, "test").unwrap();
        assert!(duplicate_recent(&cfg, &p.path).is_err());
        assert!(rename_recent(&cfg, &p.path, "changed").is_err());
        drop(lock);
        let pending = corecut_doc::save::companion(&crate::session::document_path(root), ".new");
        fs::write(&pending, b"pending").unwrap();
        assert!(duplicate_recent(&cfg, &p.path).is_err());
        assert!(rename_recent(&cfg, &p.path, "changed").is_err());
        fs::remove_file(&pending).unwrap();
        assert!(duplicate_recent(&cfg, &p.path).is_ok());
        move_reference(&cfg, &p.path, false).unwrap();
        assert!(rename_recent(&cfg, &p.path, "changed").is_err());
        assert!(duplicate_recent(&cfg, &p.path).is_err());
        assert_eq!(open(&p.path).unwrap().name, "Sketch");
        assert!(duplicate_recent(&cfg, "").is_err());
    }

    #[test]
    fn library_lock_never_truncates_an_existing_record() {
        let (dir, cfg, p) = project();
        let held = dir.path().join("unrelated.txt");
        fs::write(&held, b"existing content").unwrap();
        let lock = Path::new(&p.path).join(crate::lock::FILE);
        if fs::hard_link(&held, &lock).is_err() {
            return;
        }
        rename_recent(&cfg, &p.path, "Cut II").unwrap();
        assert_eq!(fs::read(held).unwrap(), b"existing content");
    }

    #[test]
    fn trash_expires_only_timed_shortcuts_and_preserves_original_files() {
        let (_dir, cfg, p) = project();
        let original = fs::read(manifest_path(Path::new(&p.path))).unwrap();
        move_reference(&cfg, &p.path, false).unwrap();
        let (history, _) = trash_at(&cfg, 0).unwrap();
        let at = history[0].removed_at.unwrap();
        assert_eq!(
            trash_at(&cfg, at + SHORTCUT_LIFETIME - 1).unwrap().0.len(),
            1
        );
        assert!(trash_at(&cfg, at + SHORTCUT_LIFETIME).unwrap().0.is_empty());
        write_trash(
            &cfg,
            &[Trashed {
                info: p.clone(),
                removed_at: Some(1),
            }],
        )
        .unwrap();
        assert!(removed(&cfg).is_empty());
        assert!(move_reference(&cfg, &p.path, true).is_err());
        assert_eq!(
            fs::read(manifest_path(Path::new(&p.path))).unwrap(),
            original
        );
        fs::write(cfg.join(REMOVED), serde_json::to_vec(&[p.clone()]).unwrap()).unwrap();
        assert_eq!(removed(&cfg).len(), 1);
        move_reference(&cfg, &p.path, true).unwrap();
        assert_eq!(recents(&cfg)[0].info.path, p.path);
    }
}
