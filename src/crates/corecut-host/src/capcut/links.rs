// SPDX-License-Identifier: AGPL-3.0-or-later
//! Recover media from the selected draft's own material folders and sound references.
//! Never search the general media library or pick between conflicting files.
use super::{direct_path, file_path, local};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

const MAX_ENTRIES: usize = 32_768;
const MAX_BYTES: u64 = 512 * 1024 * 1024;
type Index = HashMap<String, Vec<PathBuf>>;

/// The sound label is independent of its filename. A cache name often looks
/// like a hash, and generated speech can have a UUID instead of its words.
/// Never use this label to find a file or merge two media entries.
pub(super) fn media_name(path: &str, group: &str, material: &Value) -> String {
    if group == "audios"
        && let Some(name) = material["name"].as_str().map(str::trim)
        && !matches!(name, "" | "." | "..")
        && name.len() <= 512
        && !name.contains(['/', '\\'])
        && !name.chars().any(|c| {
            c.is_control() || matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        })
    {
        return name.to_owned();
    }
    Path::new(path)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or(if path.is_empty() {
            "Missing sound"
        } else {
            path
        })
        .to_owned()
}

#[derive(Clone, Copy, Eq, Hash, PartialEq)]
enum Panel {
    Sound,
    Music,
}

// A None entry is a conflicting or malformed reference. A later duplicate
// must never make such a key usable again.
type AudioRefs = HashMap<(Panel, String), Option<String>>;

pub(super) struct Resolver {
    root: PathBuf,
    files: Option<Index>,
    answers: HashMap<String, Option<String>>,
    audio_refs: Option<AudioRefs>,
    checked_audio: HashMap<PathBuf, bool>,
    remaining: u64,
}

impl Resolver {
    pub(super) fn new(root: &Path) -> Self {
        Self {
            root: root.to_owned(),
            files: None,
            answers: HashMap::new(),
            audio_refs: None,
            checked_audio: HashMap::new(),
            remaining: MAX_BYTES,
        }
    }

    pub(super) fn source_path(
        &mut self,
        group: &str,
        material: &Value,
        note: &mut impl FnMut(&str),
    ) -> Option<String> {
        let folder = self.root.to_str()?;
        // An explicit path, including one rejected by the normal path
        // policy, always takes precedence over secondary metadata.
        if let Some(raw) = material["path"].as_str().filter(|s| !s.trim().is_empty()) {
            return file_path(raw, folder);
        }
        if group != "audios" || !(material["path"].is_null() || material["path"].is_string()) {
            return None;
        }

        let mut alternate = None;
        for field in ["file_Path", "file_path", "local_path"] {
            if let Some(raw) = material[field].as_str().filter(|s| !s.trim().is_empty()) {
                if raw.len() > 4096 {
                    return None;
                }
                let path = file_path(raw, folder)?;
                if alternate.as_ref().is_some_and(|old| old != &path) {
                    note("conflicting local sound paths; check the original audio");
                    return None;
                }
                alternate = Some(path);
            }
        }
        let path = if let Some(path) = alternate {
            path
        } else {
            // An effect ID is not a song ID. Neither is an identifier for
            // speech generated with a particular voice or an extracted cut.
            let (panel, id) = match material["type"].as_str()? {
                "sound" => (Panel::Sound, material["effect_id"].as_str()?),
                "music" => (Panel::Music, material["music_id"].as_str()?),
                _ => return None,
            };
            if !resource_id(id) {
                return None;
            }
            let refs = self
                .audio_refs
                .get_or_insert_with(|| audio_refs(&self.root));
            let Some(Some(path)) = refs.get(&(panel, id.to_owned())) else {
                note("no unique local sound reference in this draft; check the original audio");
                return None;
            };
            path.clone()
        };
        let file = Path::new(&path);
        if !audio_name(file.file_name()?.to_str()?) || !direct_path(file, false) {
            return None;
        }
        // Keep an unavailable file for the archive resolver and manual
        // relinking. Never adopt arbitrary readable data as a sound.
        if file.try_exists().ok()? && !self.audio_file(file) {
            let recovered = self.resolve(path.clone(), note);
            if recovered != path {
                return Some(recovered);
            }
            note("the alternate sound file has no readable audio stream");
            return None;
        }
        note("used a local sound reference from the draft; verify the recovered audio");
        Some(path)
    }

    fn audio_file(&mut self, path: &Path) -> bool {
        if let Some(&valid) = self.checked_audio.get(path) {
            return valid;
        }
        // Bound both cache growth and the number of probes of new files.
        if self.checked_audio.len() >= 512 {
            return false;
        }
        let valid = direct_path(path, false)
            && audio_header(path) == Some(true)
            && corecut_media::probe(path).is_ok_and(|info| info.audio.is_some());
        self.checked_audio.insert(path.to_owned(), valid);
        valid
    }

    pub(super) fn resolve(&mut self, original: String, note: &mut impl FnMut(&str)) -> String {
        let path = Path::new(&original);
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            return original;
        };
        // A draft moved as a unit can still carry absolute paths into its
        // former folder. Match the complete project and resource suffix,
        // never a bare filename like 'intro.wav'.
        if audio_name(name)
            && let Some(copy) = moved_audio(&self.root, path)
            && matches!(path.try_exists(), Ok(false))
            && self.audio_file(&copy)
            && let Some(copy) = copy.to_str()
        {
            note("used the same sound path inside the moved draft; verify the recovered audio");
            return copy.to_owned();
        }
        if !cache_name(name) {
            return original;
        }
        let audio = audio_name(name);
        // A stock cache entry can be a stub. Check only known headers,
        // never interpret an opaque payload. Retain a normal source, a
        // read error or any unrelated user file as-is.
        let cache_stub = match path.try_exists() {
            Ok(false) => false,
            Ok(true)
                if audio
                    && path
                        .parent()
                        .is_some_and(|dir| dir.ends_with("Cache/music"))
                    && audio_header(path) == Some(false) =>
            {
                true
            }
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
                .filter(|file| audio || !cache_stub || first_box(Path::new(file)) == Some(*b"ftyp"))
                .unwrap_or(original);
        }
        let files = self.files.get_or_insert_with(|| {
            index(&self.root).unwrap_or_else(|| {
                note("archive search incomplete; relink missing files manually");
                Index::new()
            })
        });
        let Some(candidates) = files.get(name) else {
            if audio && cache_stub {
                note("unrecognized audio cache entry; check the original sound");
            }
            return original;
        };
        let result = choose(&self.root, candidates, &mut self.remaining)
            .filter(|file| !audio || self.audio_file(Path::new(file)));
        if audio && cache_stub {
            if result.is_some() {
                note(
                    "used a matching audio file from the draft archive for a cache entry; verify the sound",
                );
            } else {
                note("no unambiguous playable sound in the draft archive; relink manually");
            }
        } else if cache_stub {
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

fn resource_id(id: &str) -> bool {
    (1..=32).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_digit()) && !id.starts_with('0')
}

/// Index the draft's local sound panel only if a placement lacks a path.
/// Retain just the resource ID, panel kind and cache path. No remote field
/// is ever resolved, requested or included in the imported project.
fn audio_refs(root: &Path) -> AudioRefs {
    let mut refs = HashMap::new();
    let meta = root.join("draft_meta_info.json");
    let mut budget = 8 * 1024 * 1024 + 1;
    if !direct_path(&meta, false) {
        return refs;
    }
    let Some(Ok(value)) = super::json(&meta, &mut budget) else {
        return refs;
    };
    let rows = value["draft_materials"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|group| group["type"] == 8)
        .flat_map(|group| group["value"].as_array().into_iter().flatten());
    for (i, row) in rows.enumerate() {
        if i >= MAX_ENTRIES {
            return AudioRefs::new();
        }
        // Beat maps share the sound's resource ID but are not recordings.
        if row["file_Path"]
            .as_str()
            .is_some_and(|s| s.ends_with(".beat"))
        {
            continue;
        }
        let Some(raw) = row["extra_info"].as_str() else {
            continue;
        };
        let Ok(info) = serde_json::from_str::<Value>(raw) else {
            continue;
        };
        let panel = match info["musicPanelType"].as_str() {
            Some("musictype_sound") => Panel::Sound,
            Some("musictype_audio") => Panel::Music,
            _ => continue,
        };
        let Some(id) = info["resourceID"].as_str().filter(|s| resource_id(s)) else {
            continue;
        };
        let path = row["file_Path"]
            .as_str()
            .filter(|s| s.len() <= 4096)
            .and_then(|s| file_path(s, root.to_str()?))
            .filter(|s| {
                let p = Path::new(s);
                p.parent().is_some_and(|dir| dir.ends_with("Cache/music"))
                    && p.file_name()
                        .and_then(|v| v.to_str())
                        .is_some_and(|name| cache_name(name) && audio_name(name))
            });
        refs.entry((panel, id.to_owned()))
            .and_modify(|old| {
                if *old != path {
                    *old = None;
                }
            })
            .or_insert(path);
    }
    refs
}

fn moved_audio(root: &Path, path: &Path) -> Option<PathBuf> {
    if path.starts_with(root) {
        return None;
    }
    let project = root.file_name()?;
    let parent = path.parent()?;
    for dir in parent.ancestors().take(2) {
        if matches!(dir.file_name()?.to_str()?, "Resources" | "textReading")
            && dir.parent()?.file_name()? == project
        {
            return Some(root.join(path.strip_prefix(dir.parent()?).ok()?));
        }
    }
    None
}

fn audio_name(name: &str) -> bool {
    name.rsplit_once('.').is_some_and(|(_, ext)| {
        matches!(
            ext.to_ascii_lowercase().as_str(),
            "mp3" | "aac" | "wav" | "m4a" | "flac" | "ogg" | "opus"
        )
    })
}

// Some local sounds use an MP3 suffix on an ISO audio container. Speech
// recordings can also be MP3 data in a WAV-named file. Check signatures
// before probing fallback files, independent of the suffix.
fn audio_header(path: &Path) -> Option<bool> {
    if !local(path)?.is_file() {
        return None;
    }
    let mut h = [0; 12];
    let n = fs::File::open(path).ok()?.read(&mut h).ok()?;
    let h = &h[..n];
    Some(
        h.starts_with(b"ID3")
            || h.starts_with(b"OggS")
            || h.starts_with(b"fLaC")
            || matches!(h, [0xff, byte, ..] if byte & 0xe0 == 0xe0)
            || matches!(h.get(4..8), Some(b"ftyp" | b"moov" | b"mdat"))
            || (matches!(h.get(..4), Some(b"RIFF" | b"RF64")) && h.get(8..12) == Some(b"WAVE")),
    )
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
                | "opus"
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
    use serde_json::json;
    const KEY: &str = "0123456789abcdef0123456789abcdef.mp4";
    const SOUND: &str = "0123456789abcdef0123456789abcdef.mp3";

    fn wave(path: &Path, sample: u8) {
        // 100 ms of mono, 8-bit PCM. Exercise actual container detection
        // even when the draft's cached suffix names a different format.
        let mut bytes = b"RIFF\x44\x03\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x40\x1f\0\0\x40\x1f\0\0\x01\0\x08\0data\x20\x03\0\0".to_vec();
        bytes.resize(844, sample);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, bytes).unwrap();
    }

    fn write_index(root: &Path, files: &[&str]) {
        let mut rows: Vec<_> = files
            .iter()
            .map(|file| {
                json!({
                    "file_Path":format!("Cache/music/{file}"),
                    "extra_info":json!({"musicPanelType":"musictype_sound","resourceID":"42",
                        "url":"https://example.invalid/ignored"}).to_string()
                })
            })
            .collect();
        rows.push(json!({"file_Path":"Cache/music/opaque.beat",
            "extra_info":json!({"musicPanelType":"musictype_sound","resourceID":"42"}).to_string()}));
        let meta = json!({"draft_materials":[{"type":8,"value":rows}]});
        fs::write(root.join("draft_meta_info.json"), meta.to_string()).unwrap();
    }

    #[test]
    fn sound_labels_are_for_display_only() {
        let material = json!({"name":"  Door chime 🔔  "});
        assert_eq!(media_name(SOUND, "audios", &material), "Door chime 🔔");
        assert_eq!(media_name(KEY, "videos", &material), KEY);
        for label in ["", "../other.wav", "a\\b", "a\nb", "\u{202e}track"] {
            assert_eq!(media_name(SOUND, "audios", &json!({"name":label})), SOUND);
        }
    }

    #[test]
    fn missing_sound_path_uses_one_panel_reference_and_ignores_beat_sidecars() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let path = root.join("Cache/music").join(SOUND);
        wave(&path, 128);
        write_index(root, &[SOUND, SOUND]);
        let mut resolver = Resolver::new(root);
        let sound = json!({"path":"","type":"sound","effect_id":"42","name":"Click"});
        let actual = resolver.source_path("audios", &sound, &mut |_| {}).unwrap();
        assert_eq!(Path::new(&actual), path);
        assert_eq!(resolver.resolve(actual.clone(), &mut |_| panic!()), actual);
        for row in [
            json!({"type":"music","music_id":"42"}),
            json!({"type":"sound","music_id":"42"}),
            json!({"type":"text_to_audio","effect_id":"42"}),
            json!({"type":"sound","effect_id":"42","path":"https://example.invalid/x"}),
            json!({"type":"sound","effect_id":"42","path":"../ignored.mp3"}),
        ] {
            assert!(resolver.source_path("audios", &row, &mut |_| {}).is_none());
        }
        write_index(
            root,
            &[SOUND, "11111111111111111111111111111111.mp3", SOUND],
        );
        assert!(
            Resolver::new(root)
                .source_path("audios", &sound, &mut |_| {})
                .is_none()
        );
    }

    #[test]
    fn alternate_audio_requires_one_safe_path_and_a_readable_stream_when_present() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("chime.wav");
        wave(&file, 128);
        let mut resolver = Resolver::new(dir.path());
        let alt = json!({"file_Path":"chime.wav","local_path":"chime.wav"});
        assert_eq!(
            resolver.source_path("audios", &alt, &mut |_| {}).as_deref(),
            file.to_str()
        );
        assert!(resolver.source_path("videos", &alt, &mut |_| {}).is_none());
        for row in [
            json!({"file_path":"other.wav","local_path":"chime.wav"}),
            json!({"file_path":"../chime.wav"}),
            json!({"file_path":"//example.invalid/share.wav"}),
            json!({"local_path":"unexpected.exe"}),
        ] {
            assert!(resolver.source_path("audios", &row, &mut |_| {}).is_none());
        }
        fs::write(&file, b"#EXTM3U\n").unwrap();
        assert!(
            Resolver::new(dir.path())
                .source_path("audios", &alt, &mut |_| {})
                .is_none()
        );
    }

    #[test]
    fn moved_draft_requires_the_same_project_and_resource_subfolder() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("new/Reel");
        let sound = root.join("Resources/Day 2/step.wav");
        wave(&sound, 128);
        let mut resolver = Resolver::new(&root);
        let old = dir.path().join("old/Reel/Resources/Day 2/step.wav");
        let old_name = old.to_str().unwrap().to_owned();
        assert_eq!(
            resolver.resolve(old_name.clone(), &mut |_| {}),
            sound.to_string_lossy()
        );
        for other in [
            "old/Reel/Resources/Day 1/step.wav",
            "old/Other/Resources/Day 2/step.wav",
        ] {
            let path = dir.path().join(other).to_string_lossy().into_owned();
            assert_eq!(resolver.resolve(path.clone(), &mut |_| {}), path);
        }
        wave(&old, 129);
        assert_eq!(
            resolver.resolve(old_name.clone(), &mut |_| panic!()),
            old_name
        );
    }

    #[test]
    fn recover_missing_or_stub_sound_only_from_unambiguous_audio() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let source = root.join("Cache/music").join(SOUND);
        let name = source.to_string_lossy().into_owned();
        let copy = root.join("A/materials/audio").join(SOUND);
        wave(&copy, 128);
        let mut resolver = Resolver::new(root);
        assert_eq!(
            Path::new(&resolver.resolve(name.clone(), &mut |_| {})),
            copy
        );
        fs::create_dir_all(source.parent().unwrap()).unwrap();
        fs::write(&source, b"unavailable").unwrap();
        assert_eq!(
            Path::new(&Resolver::new(root).resolve(name.clone(), &mut |_| {})),
            copy
        );
        write_index(root, &[SOUND]);
        let sound = json!({"type":"sound","effect_id":"42"});
        let recovered = Resolver::new(root)
            .source_path("audios", &sound, &mut |_| {})
            .unwrap();
        assert_eq!(Path::new(&recovered), copy);
        assert_eq!(fs::read(&source).unwrap(), b"unavailable");
        wave(&root.join("B/materials/audio").join(SOUND), 129);
        assert_eq!(Resolver::new(root).resolve(name.clone(), &mut |_| {}), name);
        for header in [b"\0\0\0\x1cftypM4A ".as_slice(), b"ID3\x04\0\0\0\0\0\0"] {
            fs::write(&source, header).unwrap();
            assert_eq!(resolver.resolve(name.clone(), &mut |_| panic!()), name);
        }
    }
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
