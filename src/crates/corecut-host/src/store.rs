// SPDX-License-Identifier: AGPL-3.0-or-later
//! The Store owns the install directory. Keep settings and imported assets
//! in a different profile from both portable installs and unpackaged builds.
use crate::dirs::AppDirs;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

// The packager checks this versioned marker as a guard against selecting
// the standalone executable. Input hashes are checked independently.
const READY: &str = concat!("CoreCut.Store.Managed.v1.", env!("CARGO_PKG_VERSION"));

pub(crate) fn factory() -> Option<PathBuf> {
    Some(std::env::current_exe().ok()?.parent()?.join("factory"))
}

fn regular(path: &Path) -> io::Result<fs::Metadata> {
    let m = fs::symlink_metadata(path)?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes() & 0x400 != 0 {
            return Err(io::Error::other("unexpected link in the Store library"));
        }
    }
    if m.is_symlink() || !(m.is_file() || m.is_dir()) {
        return Err(io::Error::other("unexpected entry in the Store library"));
    }
    Ok(m)
}

fn folder(path: &Path) -> io::Result<()> {
    fs::create_dir_all(path)?;
    if !regular(path)?.is_dir() {
        return Err(io::Error::other("expected a library directory"));
    }
    Ok(())
}

/// Never replace an existing asset or leave a partial model on a failed
/// first run. A second process may be opening the same library.
pub(crate) fn provision(src: &Path, dir: &Path) -> io::Result<PathBuf> {
    folder(dir)?;
    let dst = dir.join(src.file_name().ok_or(io::ErrorKind::InvalidInput)?);
    if !regular(src)?.is_file() {
        return Err(io::Error::other("expected a packaged file"));
    }
    if !dst.try_exists()? {
        let mut temp = tempfile::NamedTempFile::new_in(dir)?;
        io::copy(&mut fs::File::open(src)?, temp.as_file_mut())?;
        if let Err(e) = temp.persist_noclobber(&dst)
            && e.error.kind() != io::ErrorKind::AlreadyExists
        {
            return Err(e.error);
        }
    }
    if !regular(&dst)?.is_file() {
        return Err(io::Error::other("invalid library destination"));
    }
    Ok(dst)
}

fn seed(src: &Path, dst: &Path, depth: u8) -> io::Result<()> {
    if !regular(src)?.is_dir() {
        return Err(io::Error::other("missing bundled library folder"));
    }
    folder(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        if regular(&entry.path())?.is_file() {
            provision(&entry.path(), dst)?;
        } else if depth > 0 {
            seed(&entry.path(), &dst.join(entry.file_name()), depth - 1)?;
        } else {
            return Err(io::Error::other(
                "unexpected subfolder in the Store library",
            ));
        }
    }
    Ok(())
}

fn prepare(src: &Path, dst: &Path) -> io::Result<()> {
    folder(dst)?;
    let ready = dst.join(READY);
    if ready.try_exists()? && regular(&ready)?.is_file() {
        return Ok(());
    }
    // Do not duplicate the large WAV library on first launch. Resolve its
    // read-only index in place and retain a stable path for each sound used.
    for (name, depth) in [("effects", 1), ("cards", 0), ("whisper-models", 0)] {
        seed(&src.join(name), &dst.join(name), depth)?;
    }
    match fs::File::create_new(ready) {
        Err(e) if e.kind() != io::ErrorKind::AlreadyExists => Err(e),
        _ => Ok(()),
    }
}

pub(crate) fn profile_path() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .map(|p| p.join(format!("{}.store", crate::dirs::IDENTIFIER)))
}

pub(crate) fn profile() -> Result<AppDirs, String> {
    static DIRS: OnceLock<AppDirs> = OnceLock::new();
    if let Some(dirs) = DIRS.get() {
        return Ok(dirs.clone());
    }
    let root = profile_path().ok_or("The Microsoft Store build needs a local profile.")?;
    let src = factory().ok_or("CoreCut could not locate the Store package.")?;
    prepare(&src, &root)
        .map_err(|e| format!("CoreCut could not prepare its Store library. {e}"))?;
    let dirs = AppDirs::under(&root);
    Ok(DIRS.get_or_init(|| dirs).clone())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn store_factory_is_read_only_and_retries_without_overwriting_user_work() {
        let t = tempfile::tempdir().unwrap();
        let src = t.path().join("factory");
        let dst = t.path().join("profile");
        for sub in ["effects/studio.t-sample", "cards", "sound-effects"] {
            fs::create_dir_all(src.join(sub)).unwrap();
            fs::write(src.join(sub).join("sample"), b"factory").unwrap();
        }
        assert!(prepare(&src, &dst).is_err());
        assert!(!dst.join(READY).exists());
        fs::write(dst.join("effects/studio.t-sample/sample"), b"user").unwrap();
        fs::create_dir(src.join("whisper-models")).unwrap();
        fs::write(src.join("whisper-models/english"), b"tiny").unwrap();
        prepare(&src, &dst).unwrap();
        prepare(&src, &dst).unwrap();
        assert!(dst.join(READY).is_file());
        assert_eq!(
            fs::read(dst.join("whisper-models/english")).unwrap(),
            b"tiny"
        );
        assert_eq!(
            fs::read(dst.join("effects/studio.t-sample/sample")).unwrap(),
            b"user"
        );
        assert_eq!(
            fs::read(src.join("effects/studio.t-sample/sample")).unwrap(),
            b"factory"
        );
        assert!(!dst.join("sound-effects").exists());
        let wav = provision(
            &src.join("sound-effects/sample"),
            &dst.join("sound-effects"),
        )
        .unwrap();
        assert_eq!(fs::read(wav).unwrap(), b"factory");
    }
}
