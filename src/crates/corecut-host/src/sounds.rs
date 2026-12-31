// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Jareer Abdullah

//! The user's own sound library: the Audio page's Mine shelf.
//!
//! A sound brought in here is copied into `<library>/audio/` (see
//! [`AppDirs::library`]), so it is there in every project and survives the
//! original being moved or deleted. Beside the copies is `library.json`,
//! the index: each sound's name, its file, how long it is and a small
//! envelope of it - sixty-four bars, read once at import - so the shelf
//! draws every card without decoding anything when it opens.
//!
//! Local effects use `sound-effects/library.json`. A separate optional
//! catalogue under `<data>/sounds/` supports digest-checked CC0 files.
//!
//! Nothing here touches a project. A sound put on the timeline is copied
//! again into that project's own folder by the window, so a project never
//! points into the library and removing a sound from it breaks nothing.

use std::path::{Path, PathBuf};

use corecut_core::Halt;
use serde::{Deserialize, Serialize};

use crate::AppDirs;

/// How many bars a card's envelope has.
pub const BARS: usize = 64;

/// The extensions the library takes: sound files, the way the bin's
/// import names them. A video's soundtrack is not a library sound.
pub const EXTENSIONS: [&str; 9] = [
    "mp3", "wav", "aac", "m4a", "flac", "ogg", "opus", "aif", "aiff",
];

/// One sound in the library.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Sound {
    /// Stable for as long as the sound is in the library; what a drag
    /// carries and what the index is keyed by.
    pub id: String,
    /// What the card says: the file's name without its extension, at
    /// first.
    pub name: String,
    /// The copy's file name inside the library folder.
    pub file: String,
    /// Seconds.
    pub duration: f64,
    /// A shelf of the user's choosing; empty for none. Kept for the day
    /// the shelf offers categories of one's own.
    #[serde(default)]
    pub category: String,
    /// The envelope: [`BARS`] peaks, each `0..=1`, quantised to hundredths.
    #[serde(default)]
    pub bars: Vec<f32>,
    /// When it came in, as Unix seconds: the shelf's order, newest first.
    #[serde(default)]
    pub added: u64,
}

/// The index on disk.
#[derive(Serialize, Deserialize, Default)]
struct Index {
    #[serde(default)]
    sounds: Vec<Sound>,
}

/// An optional, read-only collection alongside the user's editable library.
/// Only the card and its search tags come from the index, never a path.
#[derive(Clone, Debug, Deserialize)]
pub struct Effect {
    /// The local clip and the waveform used by its browser row.
    #[serde(flatten)]
    pub sound: Sound,
    /// Optional search terms in addition to the clip name and category.
    #[serde(default)]
    pub tags: Vec<String>,
}

/// A regular local folder or file, never a symlink or a Windows junction.
fn local_entry(path: &Path) -> Option<std::fs::Metadata> {
    let meta = path.symlink_metadata().ok()?;
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return None;
        }
    }
    (!meta.is_symlink()).then_some(meta)
}

fn bundled(dirs: &AppDirs) -> Option<PathBuf> {
    if crate::dirs::store_managed()
        && crate::dirs::store::profile_path().as_ref() == Some(&dirs.data)
    {
        Some(crate::dirs::store::factory()?.join("sound-effects"))
    } else {
        Some(dirs.data.join("sound-effects"))
    }
}

impl Effect {
    /// Resolve again at use time. A pack can have moved since the Audio
    /// page opened. A missing effect is never fetched from the network.
    pub fn path(&self, dirs: &AppDirs) -> Option<PathBuf> {
        let dir = bundled(dirs)?;
        let src = self.bundled_file(&dir)?;
        if dir != dirs.data.join("sound-effects") {
            // A Store update moves the install root. A project must keep a
            // usable link to the sound even after the old version is removed.
            return crate::dirs::store::provision(&src, &dirs.data.join("sound-effects")).ok();
        }
        Some(src)
    }

    fn bundled_file(&self, dir: &Path) -> Option<PathBuf> {
        let name = &self.sound.file;
        if !is_plain_name(name) || !is_sound(Path::new(name)) || !local_entry(dir)?.is_dir() {
            return None;
        }
        let path = dir.join(name);
        local_entry(&path)?.is_file().then_some(path)
    }
}

/// The sound-effects pack, when supplied. Read once on a worker the first
/// time Audio is shown. Never modify this index or the user's library.
pub fn effects(dirs: &AppDirs) -> Result<Vec<Effect>, String> {
    use std::collections::HashSet;
    use std::io::Read;
    #[derive(Deserialize)]
    struct Pack {
        version: u32,
        sounds: Vec<Effect>,
    }
    let dir = bundled(dirs).ok_or("Could not locate the bundled sounds")?;
    let index = dir.join("library.json");
    if !local_entry(&dir).is_some_and(|meta| meta.is_dir())
        || !local_entry(&index).is_some_and(|meta| meta.is_file())
    {
        return Ok(Vec::new());
    }
    const MAX_INDEX: u64 = 16 * 1024 * 1024;
    let mut bytes = Vec::new();
    std::fs::File::open(index)
        .and_then(|file| file.take(MAX_INDEX + 1).read_to_end(&mut bytes))
        .map_err(|err| err.to_string())?;
    if bytes.len() as u64 > MAX_INDEX {
        return Err("sound effects index is too large".into());
    }
    let mut pack: Pack = serde_json::from_slice(&bytes).map_err(|err| err.to_string())?;
    if pack.version != 1 {
        return Err("unknown sound effects index version".into());
    }
    let mut ids = HashSet::new();
    pack.sounds.retain(|effect| {
        let sound = &effect.sound;
        !sound.id.is_empty()
            && sound
                .id
                .bytes()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
            && !sound.name.trim().is_empty()
            && sound.duration.is_finite()
            && sound.duration > 0.0
            && (sound.bars.is_empty()
                || (sound.bars.len() == BARS
                    && sound.bars.iter().all(|peak| (0.0..=1.0).contains(peak))))
            && effect.bundled_file(&dir).is_some()
            && ids.insert(sound.id.clone())
    });
    Ok(pack.sounds)
}

/// The library: its folder and what is in it.
#[derive(Clone, Debug, Default)]
pub struct Library {
    /// The folder: the copies and the index beside them.
    pub dir: PathBuf,
    /// Newest first.
    pub sounds: Vec<Sound>,
}

impl Library {
    /// Where the library lives on this machine.
    pub fn dir_in(dirs: &AppDirs) -> PathBuf {
        dirs.library().join("audio")
    }

    /// The library as the index has it. A missing or unreadable index is
    /// an empty library, and a sound whose copy has gone is left out.
    pub fn open(dirs: &AppDirs) -> Library {
        Library::at(Self::dir_in(dirs))
    }

    /// The library in `dir`; see [`Library::open`].
    pub fn at(dir: PathBuf) -> Library {
        let index: Index = std::fs::read(dir.join("library.json"))
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        let sounds = index
            .sounds
            .into_iter()
            .filter(|sound| is_plain_name(&sound.file) && dir.join(&sound.file).is_file())
            .collect();
        Library { dir, sounds }
    }

    /// The copy of `sound` on disk.
    pub fn path_of(&self, sound: &Sound) -> PathBuf {
        self.dir.join(&sound.file)
    }

    /// The sound by its id.
    pub fn get(&self, id: &str) -> Option<&Sound> {
        self.sounds.iter().find(|sound| sound.id == id)
    }

    /// Writes the index, through a temporary file and a rename, so a crash
    /// mid-write leaves the last one whole.
    fn save(&self) -> Result<(), String> {
        std::fs::create_dir_all(&self.dir)
            .map_err(|error| format!("could not create {}: {error}", self.dir.display()))?;
        let index = Index {
            sounds: self.sounds.clone(),
        };
        let bytes = serde_json::to_vec_pretty(&index).map_err(|error| error.to_string())?;
        let path = self.dir.join("library.json");
        let partial = self.dir.join("library.json.partial");
        std::fs::write(&partial, bytes)
            .and_then(|()| std::fs::rename(&partial, &path))
            .map_err(|error| format!("could not write {}: {error}", path.display()))
    }

    /// Takes in a sound [`prepare`] made, and writes the index.
    pub fn add(&mut self, sound: Sound) -> Result<(), String> {
        self.sounds.retain(|held| held.id != sound.id);
        self.sounds.insert(0, sound);
        self.save()
    }

    /// Deletes the copy and forgets the sound. A copy already gone is not
    /// an error: what the person asked for is that it be gone.
    pub fn remove(&mut self, id: &str) -> Result<(), String> {
        let Some(at) = self.sounds.iter().position(|sound| sound.id == id) else {
            return Ok(());
        };
        let sound = self.sounds.remove(at);
        let path = self.path_of(&sound);
        if let Err(error) = std::fs::remove_file(&path)
            && error.kind() != std::io::ErrorKind::NotFound
        {
            self.sounds.insert(at, sound);
            return Err(format!("could not delete {}: {error}", path.display()));
        }
        self.save()
    }
}

/// Whether a path is a sound the library takes, by its extension.
pub fn is_sound(path: &Path) -> bool {
    path.extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| {
            EXTENSIONS
                .iter()
                .any(|known| known.eq_ignore_ascii_case(extension))
        })
}

/// A file name with nothing in it that could walk out of a folder.
fn is_plain_name(name: &str) -> bool {
    !name.is_empty()
        && name != "."
        && name != ".."
        && !name.contains(['/', '\\', ':'])
        && Path::new(name).file_name().is_some_and(|file| file == name)
}

/// Copies `source` into the library folder `dir` and reads what its card
/// needs: how long it is, and its envelope. Slow - a decode of the whole
/// file - so a worker's; [`Library::add`] then takes the result in on the
/// window's thread.
///
/// The copy keeps the file's own name, numbered when the folder already
/// has one by it, and a file that is not sound is refused before anything
/// is copied.
pub fn prepare(dir: &Path, source: &Path) -> Result<Sound, String> {
    if !is_sound(source) {
        return Err(format!("{} is not a sound file", source.display()));
    }
    let summary = crate::media::probe(&source.to_string_lossy())?;
    if summary.audio.is_none() {
        return Err(format!("{} has no sound in it", source.display()));
    }
    std::fs::create_dir_all(dir)
        .map_err(|error| format!("could not create {}: {error}", dir.display()))?;
    let stem = source
        .file_stem()
        .map(|stem| stem.to_string_lossy().into_owned())
        .unwrap_or_else(|| "Sound".to_owned());
    let extension = source
        .extension()
        .map(|extension| extension.to_string_lossy().to_ascii_lowercase())
        .unwrap_or_default();
    let file = free_name(dir, &stem, &extension);
    let target = dir.join(&file);
    std::fs::copy(source, &target)
        .map_err(|error| format!("could not copy {}: {error}", source.display()))?;
    let duration = summary.duration.unwrap_or(0.0);
    let bars = envelope(&target, duration).unwrap_or_default();
    let added = now();
    Ok(Sound {
        id: format!(
            "{:012x}",
            crate::media::fnv1a(format!("{file}|{added}").as_bytes()) & 0xffff_ffff_ffff
        ),
        name: stem,
        file,
        duration,
        category: String::new(),
        bars,
        added,
    })
}

/// `stem.extension` in `dir`, or `stem 2.extension` and on, whichever is
/// free, with anything that could not be a plain file name taken out.
fn free_name(dir: &Path, stem: &str, extension: &str) -> String {
    let clean: String = stem
        .chars()
        .map(|c| {
            if c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') {
                '_'
            } else {
                c
            }
        })
        .collect();
    let clean = clean.trim().trim_matches('.');
    let clean = if clean.is_empty() { "Sound" } else { clean };
    let named = |n: u32| {
        let stem = if n == 1 {
            clean.to_owned()
        } else {
            format!("{clean} {n}")
        };
        if extension.is_empty() {
            stem
        } else {
            format!("{stem}.{extension}")
        }
    };
    (1..)
        .map(named)
        .find(|name| name != "library.json" && !dir.join(name).exists())
        .unwrap_or_else(|| "Sound".to_owned())
}

/// The envelope a card draws: [`BARS`] peaks across the whole file.
pub fn envelope(path: &Path, duration: f64) -> Option<Vec<f32>> {
    // A hundred buckets a second is plenty for sixty-four bars, and a
    // tenth of the work of the timeline's resolution.
    let peaks = corecut_media::peaks::extract(path, 100, None).ok()?;
    let span = if duration > 0.0 {
        duration as f32
    } else {
        peaks.len() as f32 / peaks.buckets_per_second.max(1.0)
    };
    if span <= 0.0 {
        return None;
    }
    let pitch = span / BARS as f32;
    Some(
        (0..BARS)
            .map(|bar| {
                let (low, high) = peaks.extremes(bar as f32 * pitch, (bar + 1) as f32 * pitch);
                (high.max(-low).clamp(0.0, 1.0) * 100.0).round() / 100.0
            })
            .collect(),
    )
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |since| since.as_secs())
}

// ── CoreCut's own sounds ─────────────────────────────────────────────────

/// Optional local manifest in `<data>/sounds/manifest.json`.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Catalogue {
    /// The format: 1.
    #[serde(default)]
    pub version: u32,
    /// The sounds, in the order the shelf shows them.
    #[serde(default)]
    pub sounds: Vec<Listed>,
}

/// One sound of CoreCut's.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Listed {
    /// Stable for ever: `[a-z0-9-]`.
    pub id: String,
    /// What the row shows.
    pub name: String,
    /// Whoosh, Impact, Riser, Ambience or Music.
    #[serde(default)]
    pub category: String,
    /// The local file's name without its digest prefix.
    pub file: String,
    /// Seconds.
    #[serde(default)]
    pub duration: f64,
    /// Its size, for the progress bar; 0 when not given.
    #[serde(default)]
    pub bytes: u64,
    /// CC0-1.0, and nothing else is shown.
    #[serde(default)]
    pub license: String,
    /// Where it was found.
    #[serde(default)]
    pub source: String,
    /// Who made it, when known.
    #[serde(default)]
    pub author: String,
    /// Lowercase hex SHA-256 digest of the local file.
    #[serde(default)]
    pub sha256: String,
}

impl Listed {
    /// Whether the entry can be offered: a plain file name, an id of the
    /// shape the cache keys on, a digest to check against, and CC0.
    pub fn is_offered(&self) -> bool {
        let license = self.license.to_ascii_uppercase();
        !self.id.is_empty()
            && self
                .id
                .chars()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
            && is_plain_name(&self.file)
            && self.sha256.len() == 64
            && self.sha256.chars().all(|c| c.is_ascii_hexdigit())
            && (license == "CC0" || license == "CC0-1.0")
    }
}

impl Catalogue {
    /// Read from the manifest's bytes, keeping only the entries that can be
    /// offered.
    pub fn parse(bytes: &[u8]) -> Result<Catalogue, String> {
        let mut catalogue: Catalogue = serde_json::from_slice(bytes)
            .map_err(|error| format!("the sound list is not readable: {error}"))?;
        catalogue.sounds.retain(Listed::is_offered);
        for sound in &mut catalogue.sounds {
            sound.sha256.make_ascii_lowercase();
        }
        Ok(catalogue)
    }

    /// The sound by its id.
    pub fn get(&self, id: &str) -> Option<&Listed> {
        self.sounds.iter().find(|sound| sound.id == id)
    }
}

/// Where CoreCut's sounds and their manifest are cached: `<data>/sounds/`.
pub fn cache_dir(dirs: &AppDirs) -> PathBuf {
    dirs.data.join("sounds")
}

/// Ignore a missing or invalid optional pack during startup.
pub fn cached_catalogue(dirs: &AppDirs) -> Option<Catalogue> {
    fetch_catalogue(dirs).ok().flatten()
}

/// Read only a locally installed pack. A fresh install has no catalogue.
pub fn fetch_catalogue(dirs: &AppDirs) -> Result<Option<Catalogue>, String> {
    use std::io::Read;
    let manifest = match std::fs::File::open(cache_dir(dirs).join("manifest.json")) {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("could not open the sound list: {error}")),
    };
    const LIMIT: u64 = 4 * 1024 * 1024;
    let mut bytes = Vec::new();
    manifest
        .take(LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| format!("could not read the sound list: {error}"))?;
    if bytes.len() as u64 > LIMIT {
        return Err("the sound list exceeds 4 MiB".to_owned());
    }
    let mut catalogue = Catalogue::parse(&bytes)?;
    // The shelf opens existing files directly. Only list verified local files.
    catalogue
        .sounds
        .retain(|sound| verified_file(dirs, sound).is_ok());
    Ok(Some(catalogue))
}

/// The digest prefix lets different versions of a file coexist.
pub fn cached_file(dirs: &AppDirs, sound: &Listed) -> PathBuf {
    cache_dir(dirs).join(format!("{}-{}", &sound.sha256[..12], sound.file))
}

fn verified_file(dirs: &AppDirs, sound: &Listed) -> Result<PathBuf, Halt> {
    if !sound.is_offered() {
        return Err(Halt::Failed("invalid sound entry".to_owned()));
    }
    let target = cached_file(dirs, sound);
    if !std::fs::symlink_metadata(&target).is_ok_and(|metadata| metadata.is_file()) {
        return Err(Halt::Failed("sound file is not installed".to_owned()));
    }
    crate::models::verify(&target, &sound.sha256).map_err(Halt::Failed)?;
    Ok(target)
}

/// Verify a local CC0 file before use. Never fetch missing files remotely.
pub fn fetch_sound(
    dirs: &AppDirs,
    sound: &Listed,
    cancel: &std::sync::atomic::AtomicBool,
    progress: &mut dyn FnMut(u64, u64),
) -> Result<PathBuf, Halt> {
    if cancel.load(std::sync::atomic::Ordering::Relaxed) {
        return Err(Halt::Cancelled);
    }
    let target = verified_file(dirs, sound)?;
    progress(sound.bytes, sound.bytes);
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn optional_catalogue_uses_only_verified_local_files() {
        let root = tempfile::tempdir().unwrap();
        let dirs = AppDirs::under(root.path());
        assert!(fetch_catalogue(&dirs).unwrap().is_none());
        let sound = Listed {
            id: "test".into(),
            file: "test.wav".into(),
            license: "CC0".into(),
            bytes: 3,
            sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad".into(),
            ..Default::default()
        };
        let catalogue = Catalogue {
            version: 1,
            sounds: vec![sound.clone()],
        };
        std::fs::create_dir_all(cache_dir(&dirs)).unwrap();
        std::fs::write(
            cache_dir(&dirs).join("manifest.json"),
            serde_json::to_vec(&catalogue).unwrap(),
        )
        .unwrap();
        assert!(cached_catalogue(&dirs).unwrap().sounds.is_empty());
        let cancel = std::sync::atomic::AtomicBool::new(false);
        let load = || fetch_sound(&dirs, &sound, &cancel, &mut |_, _| {});
        let path = cached_file(&dirs, &sound);
        assert!(load().is_err());
        std::fs::write(&path, b"abc").unwrap();
        assert_eq!(fetch_catalogue(&dirs).unwrap(), Some(catalogue));
        assert_eq!(load().unwrap(), path);
        std::fs::write(&path, b"wrong").unwrap();
        assert!(cached_catalogue(&dirs).unwrap().sounds.is_empty());
        assert!(load().is_err());
        cancel.store(true, std::sync::atomic::Ordering::Relaxed);
        assert!(matches!(load(), Err(Halt::Cancelled)));
    }

    #[test]
    fn effects_are_optional_local_plain_files_and_never_mixed_with_mine() {
        let root = tempfile::tempdir().unwrap();
        let dirs = AppDirs::under(root.path());
        assert!(effects(&dirs).unwrap().is_empty());
        let pack = root.path().join("sound-effects");
        std::fs::create_dir(&pack).unwrap();
        let index = pack.join("library.json");
        std::fs::write(pack.join("click.wav"), b"fixture").unwrap();
        std::fs::write(root.path().join("outside.wav"), b"outside").unwrap();
        std::fs::write(&index, br#"{"version":1,"sounds":[
            {"id":"click","name":"Click","category":"Gaming","file":"click.wav","duration":0.2,"tags":["arcade"]},
            {"id":"click","name":"Duplicate id","file":"click.wav","duration":0.2},
            {"id":"bad:id","name":"Invalid id","file":"click.wav","duration":0.2},
            {"id":"escape","name":"Outside","file":"../outside.wav","duration":0.2},
            {"id":"bad","name":"Broken","file":"click.wav","duration":0.2,"bars":[1.2]},
            {"id":"missing","name":"Gone","file":"absent.wav","duration":0.2}
        ]}"#).unwrap();
        let found = effects(&dirs).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].sound.id, "click");
        assert_eq!(found[0].tags, ["arcade"]);
        assert_eq!(found[0].path(&dirs), Some(pack.join("click.wav")));
        assert!(Library::open(&dirs).sounds.is_empty());
        std::fs::remove_file(pack.join("click.wav")).unwrap();
        assert!(found[0].path(&dirs).is_none());
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(root.path().join("outside.wav"), pack.join("click.wav"))
                .unwrap();
            assert!(found[0].path(&dirs).is_none());
            assert!(effects(&dirs).unwrap().is_empty());
        }
        std::fs::write(&index, br#"{"version":2,"sounds":[]}"#).unwrap();
        assert!(effects(&dirs).is_err());
        std::fs::write(&index, b"broken index").unwrap();
        assert!(effects(&dirs).is_err());
    }

    fn scratch(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("corecut-sounds-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn a_name_is_numbered_rather_than_overwritten() {
        let dir = scratch("names");
        assert_eq!(free_name(&dir, "Whoosh", "wav"), "Whoosh.wav");
        std::fs::write(dir.join("Whoosh.wav"), b"x").unwrap();
        assert_eq!(free_name(&dir, "Whoosh", "wav"), "Whoosh 2.wav");
        assert_eq!(free_name(&dir, "../up", "wav"), "_up.wav");
        assert_eq!(free_name(&dir, "  ", "mp3"), "Sound.mp3");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn only_sound_files_are_taken() {
        assert!(is_sound(Path::new("/a/Rain.WAV")));
        assert!(is_sound(Path::new("b.m4a")));
        assert!(!is_sound(Path::new("clip.mp4")));
        assert!(!is_sound(Path::new("noextension")));
    }

    /// The index keeps what is added, newest first, survives a reopen, and
    /// forgets a sound whose copy has gone; a removal deletes the copy.
    #[test]
    fn the_index_round_trips_and_a_removal_deletes_the_copy() {
        let dir = scratch("index");
        let mut library = Library::at(dir.clone());
        assert!(library.sounds.is_empty());
        for (id, file) in [("a", "One.wav"), ("b", "Two.wav")] {
            std::fs::write(dir.join(file), b"riff").unwrap();
            library
                .add(Sound {
                    id: id.into(),
                    name: file.trim_end_matches(".wav").into(),
                    file: file.into(),
                    duration: 1.5,
                    category: String::new(),
                    bars: vec![0.5; BARS],
                    added: 1,
                })
                .unwrap();
        }
        let reopened = Library::at(dir.clone());
        assert_eq!(
            reopened
                .sounds
                .iter()
                .map(|s| s.id.as_str())
                .collect::<Vec<_>>(),
            ["b", "a"]
        );
        assert_eq!(reopened.get("a").unwrap().bars.len(), BARS);

        library.remove("b").unwrap();
        assert!(!dir.join("Two.wav").exists());
        std::fs::remove_file(dir.join("One.wav")).unwrap();
        assert!(
            Library::at(dir.clone()).sounds.is_empty(),
            "a missing copy is left out"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Only CC0 entries with a digest and a plain file name are offered.
    #[test]
    fn a_manifest_offers_only_what_it_can_check() {
        let digest = "A".repeat(64);
        let bytes = format!(
            r#"{{"version":1,"sounds":[
                {{"id":"whoosh-1","name":"Whoosh","category":"Whoosh","file":"w.ogg","duration":1.2,"license":"CC0-1.0","source":"s","sha256":"{digest}"}},
                {{"id":"bad","name":"No digest","file":"x.ogg","license":"CC0"}},
                {{"id":"paid","name":"Not CC0","file":"y.ogg","license":"CC-BY-4.0","sha256":"{digest}"}},
                {{"id":"up","name":"Escapes","file":"../z.ogg","license":"CC0","sha256":"{digest}"}}
            ]}}"#
        );
        let catalogue = Catalogue::parse(bytes.as_bytes()).expect("parses");
        assert_eq!(catalogue.sounds.len(), 1);
        let sound = catalogue.get("whoosh-1").unwrap();
        assert_eq!(sound.sha256, "a".repeat(64), "digests compare in lowercase");
        let dirs = AppDirs::under(Path::new("/cache"));
        assert_eq!(
            cached_file(&dirs, sound),
            Path::new("/cache/sounds/aaaaaaaaaaaa-w.ogg")
        );
        assert!(Catalogue::parse(b"not json").is_err());
    }

    /// An index that names a file outside the folder is not believed.
    #[test]
    fn an_index_cannot_point_out_of_the_folder() {
        let dir = scratch("escape");
        std::fs::write(
            dir.join("library.json"),
            br#"{"sounds":[{"id":"x","name":"x","file":"../x.wav","duration":1}]}"#,
        )
        .unwrap();
        assert!(Library::at(dir.clone()).sounds.is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
