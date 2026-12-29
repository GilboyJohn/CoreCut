// SPDX-License-Identifier: AGPL-3.0-or-later

//! A CoreCut project has settings in corecut.json and edits in project.corecut.
//! Transfer only those two documents and the bin's source files. No directory
//! walk, cache, recovery copy, source folder name or peer-chosen destination.

use std::fmt::Write as _;
use std::fs::{self, File, Metadata};
use std::io::{ErrorKind, Read};
use std::path::{Component, Path, PathBuf};

use anyhow::{Context, Result, bail, ensure};
use corecut_doc::model::{Background, Content, Cover, Item, MediaKind, Model};
use corecut_doc::{Document, Origin, Rate, file};
use serde::de::{IgnoredAny, MapAccess, Visitor};
use serde::{Deserialize, Serialize};
use serde_json::Value;

pub(crate) const LIMIT: usize = 16 * 1024 * 1024;
pub(crate) const MAX_MEDIA: usize = 4096;
const PATH_LIMIT: usize = 32_767;
const TOO_LARGE: &str = "Project settings and edits exceed the 16 MiB sharing limit";

// Same limits as corecut_api's checked_size and checked_rate.
fn frame_ok(width: u32, height: u32, rate: Rate) -> bool {
    (1..=8192).contains(&width)
        && (1..=8192).contains(&height)
        && u64::from(rate.num()) <= 240 * u64::from(rate.den())
}

// Keep the edit as text so the editor's parser sees the original numbers,
// duplicate keys and document rules. A brand new project has no edit file.
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Project {
    manifest: Manifest,
    document: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Manifest {
    #[serde(alias = "wolfcut")]
    corecut: String,
    name: String,
    video: Video,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Video {
    width: u32,
    height: u32,
    rate_num: u32,
    rate_den: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    canvas: Option<Value>,
}

impl Manifest {
    fn check(&self) -> Result<()> {
        let frame = &self.video;
        ensure!(
            frame_ok(
                frame.width,
                frame.height,
                Rate::new(frame.rate_num, frame.rate_den)?
            ),
            "Invalid project size or frame rate"
        );
        // Both spellings read by corecut_export::rgba::hex.
        if let Some(canvas) = &frame.canvas {
            let valid = match canvas {
                Value::String(text) => text.strip_prefix('#').is_some_and(|s| {
                    matches!(s.len(), 6 | 8) && s.bytes().all(|b| b.is_ascii_hexdigit())
                }),
                Value::Array(channels) => {
                    matches!(channels.len(), 3 | 4)
                        && channels
                            .iter()
                            .all(|n| n.as_u64().is_some_and(|v| v <= 255))
                }
                _ => false,
            };
            ensure!(valid, "Invalid project canvas");
        }
        Ok(())
    }
}

/// Capture a saved project without triggering the editor's recovery writes.
pub(crate) fn pack(root: &Path) -> Result<(Vec<u8>, Vec<PathBuf>)> {
    ensure!(
        inspect(root)?.is_some_and(|m| m.is_dir()),
        "Choose a local project folder"
    );
    let mut left = LIMIT;
    let settings = match read(&root.join("corecut.json"), &mut left)? {
        Some(bytes) => bytes,
        None => read(&root.join("wolfcut.json"), &mut left)?
            .context("Missing CoreCut project settings")?,
    };
    let manifest: Manifest = serde_json::from_slice(&settings)
        .context("Open and save this project in CoreCut before sharing it")?;
    manifest.check()?;
    ensure!(
        inspect(&root.join("project.corecut.new"))?.is_none(),
        "Open CoreCut to finish the pending save before sharing"
    );
    let mut files = Vec::new();
    let document = match read(&root.join("project.corecut"), &mut left)? {
        None => None,
        Some(bytes) => Some(relink(&bytes, |index, source| {
            ensure!(source.len() <= PATH_LIMIT, "Media path is too long");
            let path = Path::new(source);
            // A join onto a verbatim Windows root can remove ".." components.
            // Inspect the original relative spelling before joining it.
            let path = if path.is_absolute() {
                path.to_owned()
            } else {
                ensure!(
                    path.components()
                        .all(|c| matches!(c, Component::Normal(_) | Component::CurDir)),
                    "Invalid media path"
                );
                root.join(path)
            };
            let ext = extension(&path)?;
            validate_media(&path)
                .with_context(|| format!("Cannot share media item {}", index + 1))?;
            files.push(path);
            Ok(format!("{index}.{ext}"))
        })?),
    };
    let bytes = serde_json::to_vec(&Project { manifest, document })?;
    ensure!(bytes.len() <= LIMIT, TOO_LARGE);
    Ok((bytes, files))
}

type Restored = (Vec<u8>, Option<Vec<u8>>, Vec<PathBuf>);

/// Returns corecut.json, optional project.corecut and the final local media
/// paths. The caller verifies content hashes and installs files from staging.
pub(crate) fn unpack(bytes: &[u8], media_dir: &Path, hashes: &[[u8; 32]]) -> Result<Restored> {
    ensure!(bytes.len() <= LIMIT, TOO_LARGE);
    ensure!(hashes.len() <= MAX_MEDIA, "Too many shared media files");
    let project: Project = serde_json::from_slice(bytes).context("Invalid shared project")?;
    project.manifest.check()?;
    ensure!(
        inspect(media_dir)?.is_none_or(|m| m.is_dir()),
        "Invalid media directory"
    );
    let mut files = Vec::new();
    let document = match project.document {
        None => None,
        Some(text) => {
            let linked = relink(text.as_bytes(), |index, token| {
                let hash = hashes.get(index).context("Missing shared media")?;
                let (id, ext) = token.split_once('.').context("Missing media index")?;
                ensure!(id == index.to_string(), "Invalid media index");
                let _ = signature(ext)?;
                let mut name = String::with_capacity(70);
                for byte in hash {
                    write!(name, "{byte:02x}")?;
                }
                let path = media_dir.join(name).with_extension(ext);
                ensure!(
                    inspect(&path)?.is_none_or(|m| m.is_file()),
                    "Invalid media destination"
                );
                let local = path
                    .to_str()
                    .context("The media path must be Unicode")?
                    .to_owned();
                files.push(path);
                Ok(local)
            })?;
            Some(linked.into_bytes())
        }
    };
    ensure!(files.len() == hashes.len(), "Unexpected shared media");
    Ok((
        serde_json::to_vec_pretty(&project.manifest)?,
        document,
        files,
    ))
}

// The editor reserves space for all rows before checking the individual
// records. Count them without allocating records or accepting duplicate keys
// as one row. The folder check in the editor also walks each ancestor chain.
#[derive(Default, Deserialize)]
#[serde(default)]
struct Tables {
    #[serde(deserialize_with = "rows")]
    media: usize,
    #[serde(deserialize_with = "rows")]
    folders: usize,
    #[serde(deserialize_with = "rows")]
    sequences: usize,
    #[serde(deserialize_with = "rows")]
    lanes: usize,
    #[serde(deserialize_with = "rows")]
    items: usize,
}

fn rows<'de, D: serde::Deserializer<'de>>(data: D) -> Result<usize, D::Error> {
    struct Count;
    impl<'de> Visitor<'de> for Count {
        type Value = usize;
        fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("a CoreCut project table")
        }

        fn visit_map<A: MapAccess<'de>>(self, mut entries: A) -> Result<usize, A::Error> {
            let mut count = 0;
            while entries.next_entry::<IgnoredAny, IgnoredAny>()?.is_some() {
                count += 1;
            }
            Ok(count)
        }
    }
    data.deserialize_map(Count)
}

/// The editor can open damaged projects by setting records aside, and can
/// retain fields from future versions. Neither is safe to relink blindly.
fn relink(bytes: &[u8], mut map: impl FnMut(usize, &str) -> Result<String>) -> Result<String> {
    let tables: Tables = serde_json::from_slice(bytes).context("Invalid CoreCut edit tables")?;
    ensure!(tables.media <= MAX_MEDIA, "Too many shared media files");
    ensure!(
        tables.folders <= 512 && tables.sequences + tables.lanes + tables.items <= 65_536,
        "The edit has too many folders or timeline entries to share"
    );
    let opened = file::read(bytes).context("Unreadable CoreCut edit document")?;
    let doc = opened.document;
    ensure!(
        opened.notes.is_empty() && doc.held.is_empty(),
        "Repair the project before sharing"
    );
    ensure!(
        doc.fonts.is_empty(),
        "Projects with imported font files cannot be shared"
    );
    ensure!(
        known_records(&doc),
        "This project contains unsupported edit data"
    );
    let mut draft = doc.begin("Relink shared media", Origin(0));
    let mut length = 0;
    for (index, (id, media)) in doc.media.iter().enumerate() {
        let path = map(index, &media.path)?;
        length += path.len();
        ensure!(length <= LIMIT, TOO_LARGE);
        draft
            .media
            .update(id, |m| m.path = path)
            .context("Cannot relink media")?;
    }
    let linked = draft
        .commit()
        .map_err(|_| anyhow::anyhow!("Invalid relinked project"))?;
    let text = file::write(&linked.into_document());
    ensure!(text.len() <= LIMIT, TOO_LARGE);
    Ok(text)
}

fn known_records(doc: &Document<Model>) -> bool {
    doc.residual.is_empty()
        && !matches!(doc.cover, Some(Cover::Unknown(_)))
        && doc.media.iter().all(|(_, m)| {
            !m.path.is_empty()
                && m.residual.is_empty()
                && !matches!(m.kind, MediaKind::Unknown(_))
                && m.size
                    .is_none_or(|size| size.width.get().max(size.height.get()) <= 8192)
        })
        && doc.folders.iter().all(|(_, f)| f.residual.is_empty())
        && doc.lanes.iter().all(|(_, l)| l.residual.is_empty())
        && doc.sequences.iter().all(|(_, s)| {
            s.residual.is_empty()
                && frame_ok(s.frame.width.get(), s.frame.height.get(), s.frame.rate)
                && !matches!(s.background, Background::Unknown(_))
                && s.markers
                    .iter()
                    .all(|m| m.known().is_some_and(|v| v.residual.is_empty()))
        })
        && doc.items.iter().all(|(_, item)| known_item(item))
}

fn known_item(item: &Item) -> bool {
    item.residual.is_empty()
        && match &item.content {
            Content::Unknown { .. } => false,
            Content::Transition(effect) => effect.residual.is_empty(),
            _ => true,
        }
        && item
            .cut_in
            .as_ref()
            .is_none_or(|cut| cut.effect.residual.is_empty())
        && item
            .effects
            .iter()
            .chain(&item.filters)
            .all(|e| e.known().is_some_and(|v| v.residual.is_empty()))
        && item
            .masks
            .iter()
            .all(|m| m.known().is_some_and(|v| v.residual.is_empty()))
        && item
            .markers
            .iter()
            .all(|m| m.known().is_some_and(|v| v.residual.is_empty()))
        && item
            .packages()
            .all(|id| !id.contains(['/', '\\', ':']) && !id.contains(".."))
        && item.unheard.iter().all(known_item)
}

pub(super) fn read(path: &Path, left: &mut usize) -> Result<Option<Vec<u8>>> {
    let Some(meta) = inspect(path)? else {
        return Ok(None);
    };
    ensure!(meta.is_file(), "Invalid project file");
    ensure!(meta.len() <= *left as u64, TOO_LARGE);
    let mut bytes = Vec::new();
    File::open(path)?
        .take(*left as u64 + 1)
        .read_to_end(&mut bytes)?;
    *left = left.checked_sub(bytes.len()).context(TOO_LARGE)?;
    Ok(Some(bytes))
}

/// Check the path before any lookup, then walk from the drive down, never
/// following directory links. Missing components are fine for staged output.
pub(crate) fn inspect(path: &Path) -> Result<Option<Metadata>> {
    ensure!(path.is_absolute(), "Use a local absolute path");
    ensure!(
        path.as_os_str().len() <= PATH_LIMIT && path.components().count() <= 256,
        "Local path is too long"
    );
    #[cfg(not(windows))]
    ensure!(
        !path.as_os_str().as_encoded_bytes().starts_with(b"//"),
        "Network paths cannot be shared"
    );
    for component in path.components() {
        match component {
            #[cfg(windows)]
            Component::Prefix(prefix) => check_drive(prefix.kind())?,
            Component::RootDir => {}
            Component::Normal(name) => {
                let text = name.to_str().context("The file path must be Unicode")?;
                ensure!(!text.contains(['\\', ':', '\0']), "Invalid local path");
                #[cfg(windows)]
                ensure!(!reserved(text), "Windows device paths cannot be shared");
            }
            _ => bail!("Invalid local path"),
        }
    }
    for part in path.ancestors().collect::<Vec<_>>().into_iter().rev() {
        let meta = match fs::symlink_metadata(part) {
            Ok(meta) => meta,
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e.into()),
        };
        ensure!(
            !meta.is_symlink(),
            "Linked files and folders cannot be shared"
        );
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;
            ensure!(
                meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0,
                "Linked files and folders cannot be shared"
            );
        }
        if part == path {
            return Ok(Some(meta));
        }
        ensure!(meta.is_dir(), "Invalid local directory");
    }
    bail!("Invalid local path")
}

#[cfg(windows)]
fn check_drive(prefix: std::path::Prefix<'_>) -> Result<()> {
    use std::path::Prefix;
    use windows_sys::Win32::Storage::FileSystem::GetDriveTypeW;

    // GetDriveTypeW return codes from WinBase.h. Reject DRIVE_UNKNOWN,
    // DRIVE_NO_ROOT_DIR and DRIVE_REMOTE, including mapped network drives.
    const DRIVE_REMOVABLE: u32 = 2;
    const DRIVE_FIXED: u32 = 3;
    const DRIVE_CDROM: u32 = 5;
    const DRIVE_RAMDISK: u32 = 6;

    let (Prefix::Disk(letter) | Prefix::VerbatimDisk(letter)) = prefix else {
        bail!("Network and device paths cannot be shared");
    };
    let drive = [u16::from(letter), u16::from(b':'), u16::from(b'\\'), 0];
    // SAFETY: drive is a live, NUL-terminated UTF-16 drive root (e.g. C:\).
    let kind = unsafe { GetDriveTypeW(drive.as_ptr()) };
    ensure!(
        matches!(
            kind,
            DRIVE_FIXED | DRIVE_REMOVABLE | DRIVE_CDROM | DRIVE_RAMDISK
        ),
        "Use a local drive"
    );
    Ok(())
}

#[cfg(windows)]
fn reserved(name: &str) -> bool {
    let stem = name
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end()
        .to_ascii_uppercase();
    name.ends_with([' ', '.'])
        || matches!(
            stem.as_str(),
            "NUL" | "CON" | "AUX" | "PRN" | "CONIN$" | "CONOUT$"
        )
        || stem
            .strip_prefix("COM")
            .or_else(|| stem.strip_prefix("LPT"))
            .is_some_and(|n| {
                matches!(
                    n,
                    "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "¹" | "²" | "³"
                )
            })
}

fn extension(path: &Path) -> Result<String> {
    Ok(path
        .extension()
        .and_then(|s| s.to_str())
        .context("Missing media extension")?
        .to_ascii_lowercase())
}

/// Apply the same type checks to a source before transfer and to a staged
/// file before installation. This filters mislabeled files and playlists,
/// without running a decoder or resolving references in untrusted media.
pub(crate) fn validate_media(path: &Path) -> Result<()> {
    let check = signature(&extension(path)?)?;
    ensure!(
        inspect(path)?.is_some_and(|m| m.is_file()),
        "Media file is missing or offline"
    );
    let mut head = Vec::new();
    File::open(path)?.take(512).read_to_end(&mut head)?;
    ensure!(check(&head), "Media header does not match its file type");
    Ok(())
}

fn signature(ext: &str) -> Result<fn(&[u8]) -> bool> {
    Ok(match ext {
        "mov" | "mp4" | "m4v" | "m4a" | "heif" | "heic" | "avif" => {
            |h| matches!(h.get(4..8), Some(b"ftyp" | b"moov" | b"mdat" | b"wide"))
        }
        "mkv" | "webm" => |h| h.starts_with(b"\x1aE\xdf\xa3"),
        "avi" => |h| h.starts_with(b"RIFF") && h.get(8..12) == Some(b"AVI "),
        "m2ts" | "mts" => |h| {
            [[0, 188, 376], [4, 196, 388]]
                .iter()
                .any(|row| row.iter().all(|&i| h.get(i) == Some(&0x47)))
        },
        "wav" => |h| matches!(h.get(..4), Some(b"RIFF" | b"RF64")) && h.get(8..12) == Some(b"WAVE"),
        "mp3" | "aac" => {
            |h| h.starts_with(b"ID3") || matches!(h, [0xff, b, ..] if b & 0xe0 == 0xe0)
        }
        "flac" => |h| h.starts_with(b"fLaC"),
        "aif" | "aiff" => {
            |h| h.starts_with(b"FORM") && matches!(h.get(8..12), Some(b"AIFF" | b"AIFC"))
        }
        "ogg" | "opus" => |h| h.starts_with(b"OggS"),
        "png" => |h| h.starts_with(b"\x89PNG\r\n\x1a\n"),
        "jpg" | "jpeg" => |h| h.starts_with(b"\xff\xd8\xff"),
        "webp" => |h| h.starts_with(b"RIFF") && h.get(8..12) == Some(b"WEBP"),
        "gif" => |h| matches!(h.get(..6), Some(b"GIF87a" | b"GIF89a")),
        "bmp" => |h| h.starts_with(b"BM"),
        "tif" | "tiff" => |h| matches!(h.get(..4), Some(b"II*\0" | b"MM\0*")),
        _ => bail!("Unsupported media type"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use sha2::{Digest, Sha256};

    const VIDEO: &[u8] = b"\0\0\0\x18ftypisom";
    const IMAGE: &[u8] = b"\x89PNG\r\n\x1a\n";

    fn settings() -> Value {
        json!({"corecut":"0.2.14","name":"Demo","video":{
            "width":1280,"height":720,"rateNum":30000,"rateDen":1001,"canvas":"#123456"
        }})
    }

    fn edit(source: &Path) -> Value {
        json!({
            "corecut-project": 1, "mint":{"0":4},
            "view":{"showing":"tl1","tabs":["tl1"]},
            "media":{"m3":{"path":source,"name":"Opening","length":7_056_000_000_i64,"has_sound":true}},
            "sequences":{"tl1":{"name":"Cut 1","frame":{"width":1280,"height":720,"rate":{"num":30000,"den":1001}}}},
            "lanes":{"t2":{"sequence":"tl1","order":"i"}},
            "items":{"c4":{"lane":"t2","start":0,"len":1411200000,
                "content":{"media":{"media":"m3"}},"sound":{"volume":0.5}}}
        })
    }

    fn bundle(edit: &Value) -> Vec<u8> {
        serde_json::to_vec(&json!({"manifest":settings(),"document":edit.to_string()})).unwrap()
    }

    #[test]
    fn reopens_with_edits_and_relinks_external_and_relative_sources() -> Result<()> {
        let scratch = tempfile::tempdir()?;
        let root = scratch.path().canonicalize()?;
        let sender = root.join("sender");
        let external = root.join("original.MP4");
        let relative = sender.join("assets").join("still.png");
        fs::create_dir_all(sender.join("assets"))?;
        fs::write(&external, VIDEO)?;
        fs::write(&relative, IMAGE)?;
        fs::write(sender.join("unrelated.txt"), "never shared")?;
        let mut initial = edit(&external);
        initial["mint"]["0"] = json!(5);
        initial["media"]["m5"] = json!({"kind":"image","path":"assets/still.png","name":"Opening"});
        fs::write(sender.join("corecut.json"), settings().to_string())?;
        fs::write(sender.join("project.corecut"), initial.to_string())?;

        let (wire, sources) = pack(&sender)?;
        assert_eq!(sources, [external, relative]);
        let text = std::str::from_utf8(&wire)?;
        assert!(!text.contains("original.MP4") && !text.contains("assets/"));
        let hashes = [Sha256::digest(VIDEO).into(), Sha256::digest(IMAGE).into()];
        let receiver = root.join("receiver");
        let media = receiver.join("media");
        let (settings_bytes, saved, files) = unpack(&wire, &media, &hashes)?;
        assert!(!receiver.exists(), "unpacking only plans the writes");
        assert_eq!(
            serde_json::from_slice::<Value>(&settings_bytes)?,
            settings()
        );
        assert_eq!(
            files[0],
            media.join(format!("{:x}.mp4", Sha256::digest(VIDEO)))
        );
        assert_eq!(
            files[1],
            media.join(format!("{:x}.png", Sha256::digest(IMAGE)))
        );
        fs::create_dir_all(&media)?;
        for (source, target) in sources.iter().zip(&files) {
            fs::copy(source, target)?;
        }
        fs::write(receiver.join("corecut.json"), settings_bytes)?;
        let project = receiver.join("project.corecut");
        fs::write(&project, saved.context("missing restored edit")?)?;
        let reopened = corecut_doc::save::open(&project)?;
        assert!(reopened.notes.is_empty());
        let result: Value = serde_json::from_str(&file::write(&reopened.document))?;
        initial["media"]["m3"]["path"] = json!(files[0]);
        initial["media"]["m5"]["path"] = json!(files[1]);
        assert_eq!(initial, result);
        assert_eq!(
            pack(&receiver)?.0,
            wire,
            "a return trip reuses the same mapping"
        );
        Ok(())
    }

    #[test]
    fn fresh_project_survives_legacy_filename_but_never_drops_legacy_edits() -> Result<()> {
        let scratch = tempfile::tempdir()?;
        let root = scratch.path().canonicalize()?;
        let legacy = root.join("wolfcut.json");
        fs::write(
            &legacy,
            settings().to_string().replace("corecut", "wolfcut"),
        )?;
        let (wire, files) = pack(&root)?;
        assert!(files.is_empty());
        let (manifest, document, media) = unpack(&wire, &root.join("media"), &[])?;
        assert_eq!(serde_json::from_slice::<Value>(&manifest)?, settings());
        assert!(document.is_none() && media.is_empty());
        let mut old = settings();
        old["clips"] = json!([]);
        fs::write(&legacy, old.to_string())?;
        assert!(pack(&root).is_err());
        fs::write(root.join("corecut.json"), settings().to_string())?;
        fs::write(root.join("project.corecut.new"), "pending")?;
        assert!(pack(&root).is_err());
        Ok(())
    }

    #[test]
    fn refuses_unbound_media_extra_file_references_and_invalid_edits() -> Result<()> {
        let scratch = tempfile::tempdir()?;
        let root = scratch.path().canonicalize()?.join("media");
        let hashes = [[0x12; 32]];
        let document = edit(Path::new("0.mp4"));
        assert!(unpack(&bundle(&document), &root, &hashes).is_ok());
        assert!(unpack(&bundle(&document), &root, &[]).is_err());
        assert!(unpack(&bundle(&document), &root, &[[0; 32]; 2]).is_err());
        let mut extra: Value = serde_json::from_slice(&bundle(&document))?;
        extra["manifest"]["media"] = json!([{"path":"other.mp4"}]);
        assert!(unpack(&serde_json::to_vec(&extra)?, &root, &hashes).is_err());
        for token in [
            "../../evil.mp4",
            "0.mp4/../other",
            "0.\\other",
            "0.mp4:ads",
            "0.svg",
            "0.exe",
            "1.mp4",
            "00.mp4",
            "http://host/a.mp4",
        ] {
            let bad = edit(Path::new(token));
            assert!(unpack(&bundle(&bad), &root, &hashes).is_err(), "{token}");
        }
        let mut bad = document.clone();
        bad["fonts"] = json!([{"family":"Example","path":"../custom.ttf"}]);
        assert!(unpack(&bundle(&bad), &root, &hashes).is_err());
        bad = document.clone();
        bad["items"]["c4"]["picture"] = json!({"path":"other.mp4"});
        assert!(unpack(&bundle(&bad), &root, &hashes).is_err());
        bad = document;
        bad["items"]["c4"]["lane"] = json!("t9");
        assert!(unpack(&bundle(&bad), &root, &hashes).is_err());
        assert!(unpack(&vec![b' '; LIMIT + 1], &root, &[]).is_err());
        assert!(!root.exists());
        Ok(())
    }

    #[test]
    fn counts_repeated_keys_before_allocating_model_records() -> Result<()> {
        let body = format!(
            r#"{{"corecut-project":1,"media":{{{}"m1":0}}}}"#,
            r#""m1":0,"#.repeat(MAX_MEDIA)
        );
        let tables: Tables = serde_json::from_str(&body)?;
        assert_eq!(tables.media, MAX_MEDIA + 1);
        let err = relink(body.as_bytes(), |_, _| unreachable!()).unwrap_err();
        assert!(err.to_string().contains("Too many shared media"));
        Ok(())
    }

    #[test]
    fn bounds_file_count_project_and_sequence_frames() -> Result<()> {
        let scratch = tempfile::tempdir()?;
        let root = scratch.path().canonicalize()?;
        let mut document = edit(Path::new("0.mp4"));
        assert!(unpack(&bundle(&document), &root, &vec![[0; 32]; MAX_MEDIA + 1]).is_err());
        document["sequences"]["tl1"]["frame"]["width"] = json!(8193);
        assert!(unpack(&bundle(&document), &root, &[[0; 32]]).is_err());
        for (field, bad) in [
            ("width", 0),
            ("height", 8193),
            ("rateDen", 0),
            ("rateNum", 300000),
        ] {
            let mut invalid = settings();
            invalid["video"][field] = json!(bad);
            fs::write(root.join("corecut.json"), invalid.to_string())?;
            assert!(pack(&root).is_err(), "{field}");
        }
        Ok(())
    }

    #[test]
    fn refuses_missing_traversing_and_mislabeled_sources() -> Result<()> {
        let scratch = tempfile::tempdir()?;
        let root = scratch.path().canonicalize()?;
        let sender = root.join("project");
        fs::create_dir(&sender)?;
        fs::write(sender.join("corecut.json"), settings().to_string())?;
        fs::write(root.join("outside.mp4"), VIDEO)?;
        fs::write(sender.join("playlist.mp4"), b"#EXTM3U\nfile:other.mp4")?;
        fs::write(sender.join("text.txt"), VIDEO)?;
        for source in ["offline.mp4", "../outside.mp4", "playlist.mp4", "text.txt"] {
            fs::write(
                sender.join("project.corecut"),
                edit(Path::new(source)).to_string(),
            )?;
            assert!(pack(&sender).is_err(), "{source}");
        }
        File::create(sender.join("project.corecut"))?.set_len(LIMIT as u64 + 1)?;
        assert!(pack(&sender).is_err());
        Ok(())
    }

    #[cfg(unix)]
    #[test]
    fn rejects_links_in_sources_and_destinations() -> Result<()> {
        use std::os::unix::fs::symlink;
        let scratch = tempfile::tempdir()?;
        let root = scratch.path().canonicalize()?;
        fs::write(root.join("clip.mp4"), VIDEO)?;
        symlink(root.join("clip.mp4"), root.join("link.mp4"))?;
        symlink(&root, root.join("linked"))?;
        assert!(validate_media(&root.join("link.mp4")).is_err());
        assert!(validate_media(&root.join("linked/clip.mp4")).is_err());
        let doc = bundle(&edit(Path::new("0.mp4")));
        assert!(unpack(&doc, &root.join("linked/media"), &[[0; 32]]).is_err());
        Ok(())
    }

    #[cfg(windows)]
    #[test]
    fn rejects_devices_and_network_paths_before_file_lookup() {
        for path in [
            r"\\host\share\clip.mp4",
            r"\\?\UNC\host\share\clip.mp4",
            r"\\.\PhysicalDrive0",
        ] {
            assert!(inspect(Path::new(path)).is_err());
        }
        for device in ["nul.mp4", "COM1.mp4", "Lpt².wav", "con .jpg", "aux."] {
            assert!(reserved(device));
        }
    }
}
