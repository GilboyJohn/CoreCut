// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Jareer Abdullah and Concat contributors

//! Opt-in, video-only copies for the monitor. Only footage at the
//! playhead is considered. The monitor keeps drawing originals until a
//! complete copy is ready. The document, audio and export never see
//! the changed paths.

use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, Weak};
use std::time::SystemTime;

use corecut_core::frame::Signal;
use corecut_export::{ClipKind, ExportClip};
use corecut_media::{DecodeOptions, Decoder, EncodeOptions, Encoder, FrameSink, FrameSource};
use sha2::{Digest, Sha256};

use crate::projects::preview_metadata;

type Clips = Arc<Vec<ExportClip>>;

/// One project at one proxy resolution. Dropping the last monitor handle
/// cancels queued and running jobs, including on project close.
pub struct Proxies {
    root: PathBuf,
    height: u32,
    state: Mutex<State>,
}

#[derive(Default)]
struct State {
    busy: bool,
    // Remember an unsuitable source too, until it changes on disk.
    entries: HashMap<String, Entry>,
    view: Option<View>,
}

struct Entry {
    source: Stamp,
    ready: Option<(String, Stamp)>,
}

struct View {
    original: Weak<Vec<ExportClip>>,
    replacements: Vec<(usize, String)>,
    clips: Clips,
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct Stamp {
    bytes: u64,
    modified: SystemTime,
}

impl Stamp {
    fn read(path: &Path) -> Option<Self> {
        let meta = preview_metadata(path).ok()??;
        if !meta.is_file() || meta.len() == 0 {
            return None;
        }
        Some(Self {
            bytes: meta.len(),
            modified: meta.modified().ok()?,
        })
    }

    fn name(self, path: &str, height: u32) -> Option<String> {
        let mut hash = Sha256::new();
        hash.update(b"corecut-preview-v1");
        hash.update(self.bytes.to_le_bytes());
        hash.update(
            self.modified
                .duration_since(SystemTime::UNIX_EPOCH)
                .ok()?
                .as_nanos()
                .to_le_bytes(),
        );
        hash.update(path.as_bytes());
        Some(format!("proxy-{:x}-{height}.mp4", hash.finalize()))
    }
}

impl Proxies {
    /// Reset the scope on project or preference changes. No file I/O on
    /// the event loop.
    pub fn select(current: &mut Option<Arc<Self>>, project: &str, height: u32) {
        if !matches!(height, 540 | 720) || !local(Path::new(project)) {
            *current = None;
        } else if current
            .as_ref()
            .is_none_or(|p| p.root != Path::new(project) || p.height != height)
        {
            *current = Some(Arc::new(Self {
                root: project.into(),
                height,
                state: Mutex::default(),
            }));
        }
    }

    /// Called on the frame worker. Keep the same shared clip vector for
    /// consecutive frames so the monitor reuses its plan. Even a cache hit
    /// checks the source and copy are still there and have not changed.
    pub fn for_frame(self: &Arc<Self>, clips: &Clips, time: f64) -> (Clips, Option<ProxyJob>) {
        let mut state = self.state.lock().unwrap_or_else(|e| e.into_inner());
        let mut replacements = Vec::new();
        let mut job = None;
        let mut folder_ok = None;
        for (index, clip) in clips
            .iter()
            .enumerate()
            .filter(|(_, c)| candidate(c, time))
            .take(16)
        {
            let path = Path::new(&clip.path);
            let Some(stamp) = Stamp::read(path) else {
                continue;
            };
            if let Some(entry) = state.entries.get(&clip.path).filter(|e| e.source == stamp) {
                let Some((copy, saved)) = &entry.ready else {
                    continue;
                };
                let target = Path::new(copy);
                if !*folder_ok.get_or_insert_with(|| target.parent().is_some_and(real_folder)) {
                    continue;
                }
                if let Some(current) = Stamp::read(target) {
                    // A copy replaced in this session is no longer ours.
                    // A deleted one can be generated again.
                    if current != *saved {
                        continue;
                    }
                    replacements.push((index, copy.clone()));
                    continue;
                }
            }
            if !state.busy {
                state.busy = true;
                job = Some(ProxyJob {
                    owner: Arc::downgrade(self),
                    root: self.root.clone(),
                    height: self.height,
                    source: clip.path.clone(),
                    stamp,
                });
            }
        }
        if replacements.is_empty() {
            return (Arc::clone(clips), job);
        }
        if let Some(view) = &state.view
            && view.original.ptr_eq(&Arc::downgrade(clips))
            && view.replacements == replacements
        {
            return (Arc::clone(&view.clips), job);
        }
        let mut copy = clips.as_ref().clone();
        for (index, path) in &replacements {
            copy[*index].path.clone_from(path);
        }
        let copy = Arc::new(copy);
        state.view = Some(View {
            original: Arc::downgrade(clips),
            replacements,
            clips: Arc::clone(&copy),
        });
        (copy, job)
    }

    /// Stop using a copy that could not be decoded. Never delete a
    /// troublesome file or write over it.
    pub fn reject(&self, failed: &Clips) {
        let mut state = self.state.lock().unwrap_or_else(|e| e.into_inner());
        if state
            .view
            .as_ref()
            .is_some_and(|view| Arc::ptr_eq(&view.clips, failed))
            && let Some(view) = state.view.take()
            && let Some(original) = view.original.upgrade()
        {
            for (index, _) in view.replacements {
                if let Some(entry) = state.entries.get_mut(&original[index].path) {
                    entry.ready = None;
                }
            }
        }
    }
}

fn candidate(clip: &ExportClip, time: f64) -> bool {
    let path = Path::new(&clip.path);
    clip.kind == ClipKind::Video
        && !clip.hidden
        && time >= clip.start
        && time < clip.start + clip.duration
        && clip.color_range.is_none()
        && clip.cutout.is_none()
        && clip.masks.is_empty()
        && clip.stabilize.is_none()
        && clip.filter_chain.is_empty()
        && local(path)
        && path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|ext| {
                matches!(
                    ext.to_ascii_lowercase().as_str(),
                    "mp4" | "mov" | "m4v" | "mkv"
                )
            })
}

// The tier is the short side of a 16:9 bounding box. Preserve portrait
// orientation, round to even sides for H.264 and never enlarge.
fn dimensions(width: u32, height: u32, tier: u32) -> Option<(u32, u32)> {
    if !matches!(tier, 540 | 720)
        || width.min(height) < 2
        || width.max(height) > 8192
        || u64::from(width) * u64::from(height) > 8192 * 4320
    {
        return None;
    }
    let (w, h) = if width < height {
        (tier, tier * 16 / 9)
    } else {
        (tier * 16 / 9, tier)
    };
    let scale = (f64::from(w) / f64::from(width)).min(f64::from(h) / f64::from(height));
    let even = |n| (f64::from(n) * scale / 2.0).round() as u32 * 2;
    let (w, h) = (even(width), even(height));
    (scale < 1.0 && w.min(h) >= 16).then_some((w, h))
}

fn local(path: &Path) -> bool {
    // A saved project can contain a UNC path. Do not initiate a network
    // lookup or open a device on behalf of the background encoder.
    #[cfg(windows)]
    if let Some(Component::Prefix(prefix)) = path.components().next()
        && !matches!(
            prefix.kind(),
            std::path::Prefix::Disk(_) | std::path::Prefix::VerbatimDisk(_)
        )
    {
        return false;
    }
    path.is_absolute() && !path.components().any(|c| c == Component::ParentDir)
}

fn real_folder(path: &Path) -> bool {
    local(path)
        && path
            .ancestors()
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .all(|p| matches!(preview_metadata(p), Ok(Some(meta)) if meta.is_dir()))
}

fn directory(root: &Path) -> Option<PathBuf> {
    let mut dir = root.to_owned();
    for name in ["cache", "preview-proxies"] {
        if !real_folder(&dir) {
            return None;
        }
        dir.push(name);
        match fs::create_dir(&dir) {
            Ok(()) => (),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => (),
            Err(_) => return None,
        }
    }
    real_folder(&dir).then_some(dir)
}

// Only ever remove our own working file, in a directory we created
// exclusively. A pre-existing file or link never goes to the encoder.
struct Scratch(PathBuf);

impl Drop for Scratch {
    fn drop(&mut self) {
        if real_folder(&self.0) {
            let _ = fs::remove_file(self.0.join("work.mp4"));
            let _ = fs::remove_dir(&self.0);
        }
    }
}

/// A single background operation. Only one is outstanding per monitor.
pub struct ProxyJob {
    owner: Weak<Proxies>,
    root: PathBuf,
    height: u32,
    source: String,
    stamp: Stamp,
}

impl Drop for ProxyJob {
    fn drop(&mut self) {
        if let Some(owner) = self.owner.upgrade() {
            owner.state.lock().unwrap_or_else(|e| e.into_inner()).busy = false;
        }
    }
}

impl ProxyJob {
    /// Run on the background scheduler. Return whether the monitor still
    /// wants a redraw. Unsupported media stays on the original.
    pub fn run(self) -> bool {
        // A project switch may overlap the previous job's last frame.
        static SERIAL: Mutex<()> = Mutex::new(());
        let _slot = SERIAL.lock().unwrap_or_else(|e| e.into_inner());
        let ready = self.prepare();
        let Some(owner) = self.owner.upgrade() else {
            return false;
        };
        let mut state = owner.state.lock().unwrap_or_else(|e| e.into_inner());
        if state.entries.len() >= 256 {
            state.entries.clear();
        }
        state.entries.insert(
            self.source.clone(),
            Entry {
                source: self.stamp,
                ready,
            },
        );
        true
    }

    fn current(&self) -> bool {
        self.owner.strong_count() > 0 && Stamp::read(Path::new(&self.source)) == Some(self.stamp)
    }

    fn prepare(&self) -> Option<(String, Stamp)> {
        if !self.current() {
            return None;
        }
        let info = corecut_media::probe(&self.source).ok()?;
        let video = info.video?;
        let rate = video.frame_rate;
        let fps = rate.fps().as_f64();
        let seconds = info.duration?.as_f64();
        if video.alpha
            || video.signal != Signal::Sdr
            || video.cadence != rate
            || !matches!(video.codec.as_str(), "h264" | "hevc")
            || !(1.0..=120.0).contains(&fps)
            || !(0.0..=14400.0).contains(&seconds)
        {
            return None;
        }
        let (width, height) = dimensions(video.width, video.height, self.height)?;
        let dir = directory(&self.root)?;
        let target = dir.join(self.stamp.name(&self.source, self.height)?);
        let valid = |path: &Path| -> Option<Stamp> {
            let stamp = Stamp::read(path)?;
            let copy = corecut_media::probe(path).ok()?;
            let image = copy.video?;
            (image.width == width
                && image.height == height
                && image.frame_rate == rate
                && image.codec == "h264"
                && copy.audio.is_none()
                && ((copy.duration?.as_f64() - seconds) * fps).abs() <= 1.5
                && Stamp::read(path) == Some(stamp))
            .then_some(stamp)
        };
        if fs::symlink_metadata(&target).is_ok() {
            return Some((target.to_str()?.to_owned(), valid(&target)?));
        }
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let scratch = dir.join(format!(
            "work-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&scratch).ok()?;
        let scratch = Scratch(scratch);
        let output = scratch.0.join("work.mp4");
        let options = DecodeOptions::default()
            .in_software()
            .threaded(2)
            .scaled_to(width, height);
        let mut decoder = Decoder::open(&self.source, &options).ok()?;
        if !self.current() || !real_folder(&scratch.0) || fs::symlink_metadata(&output).is_ok() {
            return None;
        }
        let mut encoder = Encoder::create(
            &output,
            width,
            height,
            rate,
            &EncodeOptions {
                preset: "veryfast".to_owned(),
                crf: 23,
                hardware: false,
                software_only: true,
                threads: 2,
                ..EncodeOptions::default()
            },
        )
        .ok()?;
        let mut count = 0_u32;
        while let Some(frame) = decoder.next_frame().ok()? {
            // A variable-rate file may claim a fixed cadence. Require
            // every timestamp on the same grid before replacing footage.
            if self.owner.strong_count() == 0
                || (count.is_multiple_of(128) && !self.current())
                || f64::from(count) > seconds * fps + 1.0
                || (decoder.position()?.as_f64() * fps - f64::from(count)).abs() > 0.25
            {
                return None;
            }
            encoder.write_frame(&frame).ok()?;
            count += 1;
        }
        if count < 2 || (f64::from(count) - seconds * fps).abs() > 1.5 {
            return None;
        }
        encoder.finish().ok()?;
        drop(encoder);
        drop(decoder);
        if !real_folder(&scratch.0) {
            return None;
        }
        let stamp = valid(&output)?;
        if !self.current() || !real_folder(&scratch.0) {
            return None;
        }
        // Publish without replacing anything that appeared meanwhile.
        fs::hard_link(&output, &target).ok()?;
        Some((target.to_str()?.to_owned(), stamp))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use corecut_core::{Frame, time::FrameRate};

    fn folder(dir: &tempfile::TempDir) -> PathBuf {
        #[cfg(unix)]
        return dir.path().canonicalize().expect("real folder");
        #[cfg(not(unix))]
        dir.path().to_owned()
    }

    fn footage(path: &Path) -> Clips {
        let mut clip = ExportClip::blank(ClipKind::Video, 0.0, 0.4, 0);
        clip.path = path.to_str().expect("utf8").to_owned();
        let mut audio = clip.clone();
        audio.kind = ClipKind::Audio;
        Arc::new(vec![clip, audio])
    }

    #[test]
    fn only_active_local_unmasked_footage_is_eligible() {
        let temp = tempfile::tempdir().unwrap();
        let clips = footage(&folder(&temp).join("original.MOV"));
        assert!(!candidate(&clips[1], 0.0));
        let mut clip = clips[0].clone();
        assert!(candidate(&clip, 0.1));
        assert!(!candidate(&clip, 0.4));
        clip.color_range = Some(corecut_media::ColorRange::Full);
        assert!(!candidate(&clip, 0.1));
        clip.color_range = None;
        clip.path = "https://example.invalid/clip.mp4".to_owned();
        assert!(!candidate(&clip, 0.1));
        #[cfg(windows)]
        assert!(!local(Path::new(r"\\server\media\clip.mp4")));
    }

    #[test]
    fn fits_without_enlarging_or_turning_the_frame() {
        assert_eq!(dimensions(3840, 2160, 540), Some((960, 540)));
        assert_eq!(dimensions(2160, 3840, 720), Some((720, 1280)));
        assert_eq!(dimensions(1080, 1080, 540), Some((540, 540)));
        assert_eq!(dimensions(1280, 720, 720), None);
        assert_eq!(dimensions(3840, 2160, 0), None);
        assert_eq!(dimensions(0, 1080, 540), None);
        assert_eq!(dimensions(u32::MAX, 2160, 540), None);
    }

    #[test]
    fn changing_the_source_or_tier_changes_the_name() {
        let stamp = Stamp {
            bytes: 80,
            modified: SystemTime::UNIX_EPOCH,
        };
        let name = stamp.name("a", 540);
        assert_ne!(name, stamp.name("b", 540));
        assert_ne!(name, stamp.name("a", 720));
        assert_ne!(
            name,
            Stamp {
                bytes: 100,
                ..stamp
            }
            .name("a", 540)
        );
        assert_ne!(
            name,
            Stamp {
                modified: SystemTime::now(),
                ..stamp
            }
            .name("a", 540)
        );
    }

    #[test]
    fn only_one_job_and_changing_scope_cancels_it() {
        let temp = tempfile::tempdir().unwrap();
        let root = folder(&temp);
        let source = root.join("test.mp4");
        fs::write(&source, b"placeholder").unwrap();
        let clips = footage(&source);
        let mut scope = None;
        let project = root.to_str().unwrap();
        Proxies::select(&mut scope, project, 540);
        let cache = scope.as_ref().unwrap();
        assert!(cache.for_frame(&clips, 1.0).1.is_none());
        let job = cache.for_frame(&clips, 0.0).1.unwrap();
        assert!(cache.for_frame(&clips, 0.0).1.is_none());
        Proxies::select(&mut scope, project, 720);
        assert!(!job.run());
        let job = scope.as_ref().unwrap().for_frame(&clips, 0.0).1.unwrap();
        Proxies::select(&mut scope, project, 0);
        assert!(scope.is_none());
        assert!(!job.run());
        assert!(!root.join("cache").exists());
    }

    #[cfg(unix)]
    #[test]
    fn a_linked_cache_is_never_followed() {
        use std::os::unix::fs::symlink;
        let temp = tempfile::tempdir().unwrap();
        let root = folder(&temp);
        let other = tempfile::tempdir().unwrap();
        symlink(other.path(), root.join("cache")).unwrap();
        assert!(directory(&root).is_none());
        assert_eq!(fs::read_dir(other.path()).unwrap().count(), 0);
    }

    #[test]
    fn builds_a_video_only_proxy_and_reuses_it() {
        let temp = tempfile::tempdir().unwrap();
        let root = folder(&temp);
        let path = root.join("source.mp4");
        let options = EncodeOptions {
            hardware: false,
            software_only: true,
            threads: 2,
            ..EncodeOptions::default()
        };
        let encoder = Encoder::create(&path, 1280, 720, FrameRate::THIRTY, &options);
        if cfg!(target_os = "linux") && encoder.is_err() {
            eprintln!("software H.264 unavailable in this FFmpeg build");
            return;
        }
        let mut encoder = encoder.expect("software H.264 encoder");
        let mut frame = Frame::black(1280, 720);
        for index in 0..12 {
            frame.fill([200, index * 10, 30, 255]);
            encoder.write_frame(&frame).unwrap();
        }
        encoder.finish().unwrap();
        drop(encoder);
        let clips = footage(&path);
        let mut scope = None;
        Proxies::select(&mut scope, root.to_str().unwrap(), 540);
        let cache = scope.unwrap();
        let (before, job) = cache.for_frame(&clips, 0.0);
        assert!(Arc::ptr_eq(&before, &clips));
        assert!(job.unwrap().run());
        let (after, job) = cache.for_frame(&clips, 0.0);
        assert!(job.is_none());
        assert_ne!(after[0].path, clips[0].path);
        assert_eq!(after[1].path, clips[1].path);
        assert_eq!(Path::new(&clips[0].path), path);
        let copy = Path::new(&after[0].path);
        let info = corecut_media::probe(copy).unwrap();
        let video = info.video.unwrap();
        assert_eq!((video.width, video.height), (960, 540));
        assert!(info.audio.is_none());
        assert_eq!(video.frame_rate, FrameRate::THIRTY);
        assert!(Arc::ptr_eq(&after, &cache.for_frame(&clips, 0.2).0));
        let stamp = Stamp::read(copy);
        let mut reopened = None;
        Proxies::select(&mut reopened, root.to_str().unwrap(), 540);
        let reopened = reopened.unwrap();
        assert!(reopened.for_frame(&clips, 0.0).1.unwrap().run());
        assert_eq!(reopened.for_frame(&clips, 0.0).0[0].path, after[0].path);
        assert!(Stamp::read(copy) == stamp);
        fs::remove_file(copy).unwrap();
        let (fallback, retry) = cache.for_frame(&clips, 0.0);
        assert!(Arc::ptr_eq(&fallback, &clips));
        assert!(retry.is_some());
        fs::remove_file(&path).unwrap();
        assert!(Arc::ptr_eq(&cache.for_frame(&clips, 0.0).0, &clips));
    }
}
