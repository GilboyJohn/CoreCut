// SPDX-License-Identifier: AGPL-3.0-or-later
//! Recover missing or non-video cache entries from the selected draft's own material folders.
//! Never search the general media library or pick between conflicting files.
use super::local;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

const MAX_ENTRIES: usize = 32_768;
const MAX_BYTES: u64 = 512 * 1024 * 1024;
type Index = HashMap<String, Vec<PathBuf>>;

pub(super) struct Resolver {
    root: PathBuf,
    files: Option<Index>,
    answers: HashMap<String, Option<String>>,
    remaining: u64,
}

impl Resolver {
    pub(super) fn new(root: &Path) -> Self {
        Self {
            root: root.to_owned(),
            files: None,
            answers: HashMap::new(),
            remaining: MAX_BYTES,
        }
    }

    pub(super) fn resolve(&mut self, original: String, note: &mut impl FnMut(&str)) -> String {
        let path = Path::new(&original);
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            return original;
        };
        // A generated cache key is much less ambiguous than 'intro.mp4'.
        // Ordinary user filenames stay available to the manual relink dialog.
        if !cache_name(name) {
            return original;
        }
        // A stock cache entry can exist without being an MP4. Check only
        // the first box, never interpret an opaque cache payload. Retain a
        // normal source, a read error or any unrelated user file as-is.
        let cache_stub = match path.try_exists() {
            Ok(false) => false,
            Ok(true)
                if path
                    .parent()
                    .is_some_and(|dir| dir.ends_with("Cache/onlineMaterial"))
                    && name.ends_with(".mp4")
                    && matches!(first_box(path), Some(kind) if !matches!(&kind,
                    b"ftyp" | b"moov" | b"mdat" | b"free" | b"skip" | b"wide" | b"styp" | b"moof")) =>
            {
                true
            }
            _ => return original,
        };
        if let Some(result) = self.answers.get(name) {
            return result
                .clone()
                .filter(|file| !cache_stub || first_box(Path::new(file)) == Some(*b"ftyp"))
                .unwrap_or(original);
        }
        let files = self.files.get_or_insert_with(|| {
            index(&self.root).unwrap_or_else(|| {
                note("archive search incomplete; relink missing files manually");
                Index::new()
            })
        });
        let Some(candidates) = files.get(name) else {
            return original;
        };
        let result = choose(&self.root, candidates, &mut self.remaining);
        if cache_stub {
            if let Some(ref file) = result
                && first_box(Path::new(file)) == Some(*b"ftyp")
            {
                note(
                    "used a matching MP4 in the draft archive instead of a non-video cache entry; verify the recovered clips",
                );
            } else {
                note("no unambiguous MP4 in the draft archive; check the cache clip manually");
                return original;
            }
        } else if result.is_some() {
            note("relinked missing cache media from the draft archive; verify the recovered clips");
        } else {
            note("ambiguous or unreadable draft archive; relink missing files manually");
        }
        self.answers.insert(name.to_owned(), result.clone());
        result.unwrap_or(original)
    }
}

// The caller has checked the original's path with direct_path and the
// archive through index and choose. A box signature is not a decode test.
fn first_box(path: &Path) -> Option<[u8; 4]> {
    if !local(path)?.is_file() {
        return None;
    }
    let mut header = [0; 8];
    fs::File::open(path).ok()?.read_exact(&mut header).ok()?;
    Some(header[4..].try_into().unwrap())
}

fn cache_name(name: &str) -> bool {
    let Some((stem, extension)) = name.rsplit_once('.') else {
        return false;
    };
    matches!(stem.len(), 32 | 40 | 64)
        && stem.bytes().all(|c| c.is_ascii_hexdigit())
        && matches!(
            extension.to_ascii_lowercase().as_str(),
            "mp4"
                | "mov"
                | "m4v"
                | "webm"
                | "mkv"
                | "mp3"
                | "aac"
                | "wav"
                | "m4a"
                | "flac"
                | "ogg"
                | "jpg"
                | "jpeg"
                | "png"
                | "webp"
                | "gif"
        )
}

fn index(root: &Path) -> Option<Index> {
    let mut files = Index::new();
    let mut todo = vec![(root.to_owned(), 0)];
    let mut left = MAX_ENTRIES;
    // Only visit [one archive directory/]materials/{video,audio,image,...}.
    // A partial index cannot prove uniqueness so abandon it at the limit.
    while let Some((dir, level)) = todo.pop() {
        if !local(&dir)?.is_dir() {
            continue;
        }
        for entry in fs::read_dir(&dir).ok()? {
            left = left.checked_sub(1)?;
            let entry = entry.ok()?;
            let path = entry.path();
            let Some(meta) = local(&path) else {
                continue;
            };
            let Some(name) = path.file_name().and_then(|v| v.to_str()) else {
                continue;
            };
            if meta.is_dir() {
                match (level, name) {
                    (0 | 1, "materials") => todo.push((path, 2)),
                    (0, _) if !name.starts_with('.') => todo.push((path, 1)),
                    (2, "audio" | "video" | "image" | "photo" | "sticker") => todo.push((path, 3)),
                    _ => (),
                }
            } else if level >= 2 && meta.is_file() && cache_name(name) {
                files.entry(name.to_owned()).or_default().push(path);
            }
        }
    }
    for paths in files.values_mut() {
        paths.sort_unstable();
    }
    Some(files)
}

fn choose(root: &Path, paths: &[PathBuf], remaining: &mut u64) -> Option<String> {
    let root = root.canonicalize().ok()?;
    let mut previous = None;
    for path in paths {
        let meta = local(path)?;
        if !meta.is_file() || meta.len() == 0 || !path.canonicalize().ok()?.starts_with(&root) {
            return None;
        }
        if paths.len() > 1 {
            *remaining = remaining.checked_sub(meta.len())?;
            let mut reader = fs::File::open(path).ok()?.take(meta.len());
            let mut hash = Sha256::new();
            if io::copy(&mut reader, &mut hash).ok()? != meta.len() {
                return None;
            }
            let digest = hash.finalize();
            if previous.replace(digest).is_some_and(|old| old != digest) {
                return None;
            }
        }
    }
    Some(paths.first()?.to_str()?.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    const KEY: &str = "0123456789abcdef0123456789abcdef.mp4";
    fn archive(root: &Path, directory: &str, data: &[u8]) -> PathBuf {
        let parent = root.join(directory).join("materials").join("video");
        fs::create_dir_all(&parent).unwrap();
        let candidate = parent.join(KEY);
        fs::write(&candidate, data).unwrap();
        candidate
    }
    #[test]
    fn recover_only_matching_local_copies_and_prefer_existing_media() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join(KEY);
        let name = source.to_string_lossy().into_owned();
        let first = archive(dir.path(), "A", b"sample");
        archive(dir.path(), "B", b"sample");
        let mut resolver = Resolver::new(dir.path());
        let mut messages = Vec::new();
        assert_eq!(
            resolver.resolve(name.clone(), &mut |s| messages.push(s.to_string())),
            first.to_string_lossy()
        );
        assert_eq!(messages.len(), 1);
        fs::write(&source, b"existing").unwrap();
        assert_eq!(resolver.resolve(name.clone(), &mut |_| panic!()), name);
        assert_eq!(fs::read(source).unwrap(), b"existing");
    }
    #[test]
    fn only_recover_non_video_stock_entries_from_consistent_mp4_copies() {
        let dir = tempfile::tempdir().unwrap();
        let cache = dir.path().join("Cache/onlineMaterial");
        fs::create_dir_all(&cache).unwrap();
        let source = cache.join(KEY);
        let name = source.to_string_lossy().into_owned();
        fs::write(&source, b"not a movie").unwrap();
        let mp4 = b"\0\0\0\x10ftypisom\0\0\0\0";
        let first = archive(dir.path(), "A", mp4);
        let other = archive(dir.path(), "B", mp4);
        let mut resolver = Resolver::new(dir.path());
        let mut notes = Vec::new();
        assert_eq!(
            resolver.resolve(name.clone(), &mut |s| notes.push(s.to_owned())),
            first.to_string_lossy()
        );
        assert_eq!(notes.len(), 1);
        assert_eq!(fs::read(&source).unwrap(), b"not a movie");
        fs::write(&source, mp4).unwrap();
        assert_eq!(resolver.resolve(name.clone(), &mut |_| panic!()), name);
        fs::write(&source, b"not a movie").unwrap();
        fs::write(&other, b"another file").unwrap();
        assert_eq!(
            Resolver::new(dir.path()).resolve(name.clone(), &mut |_| {}),
            name
        );
        fs::write(&first, b"another file").unwrap();
        assert_eq!(
            Resolver::new(dir.path()).resolve(name.clone(), &mut |_| {}),
            name
        );
    }
    #[test]
    fn reject_different_content_including_same_size_and_stop_at_budget() {
        let dir = tempfile::tempdir().unwrap();
        let a = archive(dir.path(), "A", b"clip1");
        let b = archive(dir.path(), "B", b"clip2");
        let name = dir.path().join(KEY).to_string_lossy().into_owned();
        assert_eq!(
            Resolver::new(dir.path()).resolve(name.clone(), &mut |_| {}),
            name
        );
        fs::write(&b, b"clip1").unwrap();
        let mut budget = 8;
        assert_eq!(choose(dir.path(), &[a, b], &mut budget), None);
    }
    #[test]
    fn ignore_ordinary_filenames_and_unrelated_directories() {
        let dir = tempfile::tempdir().unwrap();
        archive(dir.path(), "A/deeper", b"other");
        assert!(index(dir.path()).unwrap().is_empty());
        assert!(!cache_name("intro.mp4"));
        assert!(!cache_name("0123456789abcdef0123456789abcdef.exe"));
    }
    #[cfg(unix)]
    #[test]
    fn skip_links_to_other_projects() {
        let dir = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        archive(other.path(), "A", b"outside");
        std::os::unix::fs::symlink(other.path().join("A"), dir.path().join("link")).unwrap();
        assert!(index(dir.path()).unwrap().is_empty());
    }
}
