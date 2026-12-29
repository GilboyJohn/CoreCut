// SPDX-License-Identifier: AGPL-3.0-or-later

//! One first-run pass over local, editable drafts. The state file is also
//! the lock shared by simultaneous app launches. A process exit while it
//! says "running" leaves the next launch free to pick up completed copies.

use super::{direct_path, is_draft, local};
use crate::{AppDirs, ProjectInfo, projects};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

const RUNNING: &[u8] = b"CoreCut local import v1\n";
const FINISHED: &[u8] = b"finished\n";
const MAX_DIRECTORIES: usize = 32_768;
const MAX_PROJECTS: usize = 4_096;
const MAX_CONFIG: u64 = 256 * 1024;
const REPORT: &str = "CapCut import report.txt";

/// Only supported editor preferences cross the boundary. Do not deserialize
/// a foreign profile into CoreCut preferences or transfer account state.
#[derive(Default, Debug)]
pub struct Settings {
    /// Use hardware video encoding when available.
    pub encode: Option<bool>,
    /// Use hardware video decoding when available.
    pub decode: Option<bool>,
    /// Default duration for still images, in milliseconds.
    pub still_ms: Option<u32>,
    /// Preferred project frame rate as numerator and denominator.
    pub rate: Option<(u32, u32)>,
    /// Select drop-frame timecode display.
    pub drop_frame: Option<bool>,
    /// Interface language code to match against the installed translations.
    pub language: Option<String>,
    /// The selected keyboard profile for the window to translate by command.
    pub shortcuts: Option<super::shortcuts::Profile>,
}

pub(super) fn fields(path: &Path, mut take: impl FnMut(&str, &str)) {
    if !direct_path(path, false)
        || !local(path).is_some_and(|m| m.is_file() && m.len() <= MAX_CONFIG)
    {
        return;
    }
    let mut text = String::new();
    let Ok(file) = File::open(path) else {
        return;
    };
    if file.take(MAX_CONFIG + 1).read_to_string(&mut text).is_err()
        || text.len() as u64 > MAX_CONFIG
    {
        return;
    }
    let mut general = false;
    for line in text.trim_start_matches('\u{feff}').lines().map(str::trim) {
        if line.starts_with('[') {
            general = line == "[General]";
            continue;
        }
        if general && let Some((k, v)) = line.split_once('=') {
            take(k.trim(), v.trim());
        }
    }
}

// Home and the first-run import must use the same discovery rules.
// Read only the explicitly configured local draft folder, never a parent
// or a cloud account folder that happens to sit next to the saved edits.
pub(super) fn local_roots(user: &Path) -> Vec<PathBuf> {
    let default = user.join("Projects/com.lveditor.draft");
    let mut roots = vec![default];
    fields(&user.join("Config/globalSetting"), |k, v| {
        if k != "currentCustomDraftPath" || v.len() > 4096 {
            return;
        }
        let path = PathBuf::from(v);
        if path.is_absolute()
            && path.file_name().is_some_and(|f| f == "com.lveditor.draft")
            && direct_path(&path, true)
            && !roots.contains(&path)
            && roots.len() == 1
        {
            roots.push(path);
        }
    });
    roots.retain(|path| path.is_absolute() && direct_path(path, true));
    roots
}

fn settings(config: &Path) -> Settings {
    let mut out = Settings::default();
    if cfg!(windows) {
        out.shortcuts = super::shortcuts::from_config(config, 0);
    }
    let (mut n, mut d) = (None, None);
    fields(&config.join("globalSetting"), |key, v| match key {
        "hardwareEncodeEnable" => out.encode = v.parse().ok(),
        "hardwareDecodeEnable" => out.decode = v.parse().ok(),
        "imageDefaultSecondDuration" => {
            out.still_ms = v
                .parse::<f64>()
                .ok()
                .filter(|s| (0.1..=60.).contains(s))
                .map(|s| (s * 1000.).round() as u32)
        }
        "fpsNumerator" => n = v.parse::<u32>().ok().filter(|x| *x > 0),
        "fpsDenominator" => d = v.parse::<u32>().ok().filter(|x| *x > 0),
        "isDropFrame" => out.drop_frame = v.parse().ok(),
        _ => {}
    });
    out.rate = n.zip(d);
    fields(&config.join("language_setting"), |key, v| {
        if key == "group"
            && (2..=12).contains(&v.len())
            && v.bytes()
                .all(|b| b.is_ascii_alphabetic() || matches!(b, b'-' | b'_'))
        {
            out.language = Some(v.replace('_', "-"));
        }
    });
    out
}

fn directory(path: &Path) -> io::Result<()> {
    if direct_path(path, true) {
        return Ok(());
    }
    if !direct_path(path, false) {
        return Err(io::Error::other("unsafe project directory"));
    }
    fs::create_dir_all(path)?;
    if !direct_path(path, true) {
        return Err(io::Error::other("unsafe project directory"));
    }
    Ok(())
}

fn absent(path: &Path) -> bool {
    path.symlink_metadata()
        .is_err_and(|e| e.kind() == io::ErrorKind::NotFound)
}

/// A claimed onboarding pass for a single fresh CoreCut profile.
pub struct Pass {
    dirs: AppDirs,
    state: File,
    roots: Vec<PathBuf>,
    /// Supported preferences read from the local profile.
    pub settings: Settings,
    drafts: Vec<PathBuf>,
    applied: Vec<&'static str>,
}

/// Results of a single import, including the report saved beside the copies.
#[derive(Default)]
pub struct Summary {
    /// Number of new editable copies added to the Library.
    pub imported: usize,
    /// Number of entries flagged for inspection.
    pub review: usize,
    /// Whether the user stopped the import before completion.
    pub stopped: bool,
    /// Local path of the per-run report.
    pub report: PathBuf,
}

impl Pass {
    /// Only native desktop data roots, never the current working directory,
    /// shell history, network storage or an arbitrary user-supplied path.
    pub fn first_run(dirs: &AppDirs) -> Option<Self> {
        let mut roots = Vec::new();
        if cfg!(windows) {
            roots.push(PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("CapCut/User Data"));
        } else if cfg!(target_os = "macos") {
            let home = PathBuf::from(std::env::var_os("HOME")?);
            roots.push(home.join("Movies/CapCut/User Data"));
            roots.push(
                home.join("Library/Containers/com.lemon.lvoverseas/Data/Movies/CapCut/User Data"),
            );
        }
        roots.retain(|p| p.is_absolute() && direct_path(p, true));
        if roots.is_empty() {
            return None;
        }
        Self::claim(dirs, roots)
    }

    fn claim(dirs: &AppDirs, roots: Vec<PathBuf>) -> Option<Self> {
        let marker = dirs.config.join("local-import-v1.state");
        let fresh = absent(&marker);
        if fresh
            && ["settings.json", "recents.json", "removed-projects.json"]
                .iter()
                .any(|name| !absent(&dirs.config.join(name)))
        {
            return None;
        }
        directory(&dirs.config).ok()?;
        directory(&dirs.data).ok()?;
        if !direct_path(&marker, false) {
            return None;
        }
        let mut state = OpenOptions::new()
            .create_new(fresh)
            .read(true)
            .append(true)
            .open(&marker)
            .ok()?;
        state.try_lock().ok()?;
        if fresh {
            state.write_all(RUNNING).ok()?;
            state.sync_all().ok()?;
        } else {
            if state.metadata().ok()?.len() != RUNNING.len() as u64 {
                return None;
            }
            let mut tag = [0; RUNNING.len()];
            state.read_exact(&mut tag).ok()?;
            if tag.as_slice() != RUNNING {
                return None;
            }
        }
        let settings = if fresh {
            settings(&roots.first()?.join("Config"))
        } else {
            Settings::default()
        };
        Some(Self {
            dirs: dirs.clone(),
            state,
            roots,
            settings,
            drafts: Vec::new(),
            applied: Vec::new(),
        })
    }

    /// Publish a first-run preferences file once, without racing an editor
    /// that has already saved changes. The caller supplies only approved fields.
    pub fn seed(&mut self, bytes: &[u8], applied: Vec<&'static str>) -> io::Result<()> {
        if applied.is_empty() {
            return Ok(());
        }
        let file = self.dirs.config.join("settings.json");
        if !absent(&file) {
            return Ok(());
        }
        let mut target = File::create_new(file)?;
        target.write_all(bytes)?;
        target.sync_all()?;
        self.applied = applied;
        Ok(())
    }

    /// Collect eligible saved drafts up to the directory and project limits.
    pub fn scan(mut self) -> io::Result<Self> {
        let mut roots = BTreeSet::new();
        for user in &self.roots {
            roots.extend(local_roots(user));
        }
        let mut seen = BTreeSet::new();
        let mut examined = 0;
        for root in roots {
            if !direct_path(&root, true) {
                continue;
            }
            for entry in fs::read_dir(root)? {
                examined += 1;
                if examined > MAX_DIRECTORIES {
                    return Err(io::Error::other("draft directory limit reached"));
                }
                let entry = entry?;
                let path = entry.path();
                if entry.file_name().to_string_lossy().starts_with('.') || !is_draft(&path) {
                    continue;
                }
                let key = source_key(&path);
                if seen.insert(key) {
                    if self.drafts.len() >= MAX_PROJECTS {
                        return Err(io::Error::other("draft count exceeds this import pass"));
                    }
                    self.drafts.push(path);
                }
            }
        }
        self.drafts.sort();
        Ok(self)
    }

    /// Number of projects collected by the scan.
    pub fn count(&self) -> usize {
        self.drafts.len()
    }

    /// Import in order, reporting progress and checking for cancellation between projects.
    pub fn run(
        mut self,
        stop: &AtomicBool,
        mut progress: impl FnMut(usize, usize),
    ) -> io::Result<Summary> {
        let output = self.dirs.data.join("CapCut imports");
        directory(&output)?;
        let mut summary = Summary {
            report: output.join(REPORT),
            ..Default::default()
        };
        let mut number = 1;
        let mut report = loop {
            match File::create_new(&summary.report) {
                Ok(file) => break file,
                Err(e) if e.kind() == io::ErrorKind::AlreadyExists && number < 1024 => {
                    number += 1;
                    summary.report = output.join(format!("CapCut import report {number}.txt"));
                }
                Err(e) => return Err(e),
            }
        };
        writeln!(
            report,
            "CoreCut · First-run import\nSource files and media remain in place."
        )?;
        if !self.applied.is_empty() {
            writeln!(report, "Settings applied: {}", self.applied.join(", "))?;
        }
        let mut batch = Vec::new();
        for (i, source) in self.drafts.iter().enumerate() {
            if stop.load(Ordering::Acquire) {
                summary.stopped = true;
                break;
            }
            progress(i + 1, self.count());
            let label = source
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .chars()
                .filter(|c| !c.is_control())
                .take(160)
                .collect::<String>();
            match copy(source, &output) {
                Ok((project, notes)) => {
                    if !notes.is_empty() {
                        summary.review += 1;
                    }
                    writeln!(report, "{} · {label} · {}", i + 1, project.path)?;
                    for note in notes {
                        writeln!(report, "  - {note}")?;
                    }
                    batch.push(project);
                    summary.imported += 1;
                }
                Err(why) => {
                    summary.review += 1;
                    writeln!(report, "{} · {label} · {why}", i + 1)?;
                }
            }
            if batch.len() >= 16 {
                projects::add_imports(&self.dirs.config, &batch)?;
                batch.clear();
            }
        }
        projects::add_imports(&self.dirs.config, &batch)?;
        writeln!(
            report,
            "{} · {} imported · {} to review\n",
            if summary.stopped {
                "Stopped"
            } else {
                "Complete"
            },
            summary.imported,
            summary.review
        )?;
        report.sync_all()?;
        self.state.write_all(FINISHED)?;
        self.state.sync_all()?;
        Ok(summary)
    }
}

// A distinct destination per source, even when two drafts share their
// display name. A crash between saving and indexing resumes from disk.
fn source_key(source: &Path) -> String {
    let mut path = source.to_string_lossy().into_owned();
    if cfg!(windows) {
        path = path.replace('/', "\\").to_lowercase();
    }
    format!("{:x}", Sha256::digest(path.as_bytes()))
}

fn copy(source: &Path, output: &Path) -> Result<(ProjectInfo, Vec<String>), &'static str> {
    let destination = output.join(&source_key(source)[..24]);
    if !absent(&destination) {
        if !direct_path(&destination, true) {
            return Err("Unverified destination left unchanged.");
        }
        let mut entries =
            fs::read_dir(destination).map_err(|_| "Could not check previous import.")?;
        if let Some(Ok(entry)) = entries.next()
            && entries.next().is_none()
        {
            let root = entry.path();
            let manifest = root.join("corecut.json");
            if direct_path(&root, true)
                && direct_path(&manifest, false)
                && local(&manifest).is_some_and(|m| m.is_file() && m.len() <= 1024 * 1024)
                && local(&crate::session::document_path(&root))
                    .is_some_and(|m| m.is_file() && m.len() > 0)
                && let Some(path) = root.to_str()
                && let Ok(project) = projects::open(path)
            {
                return Ok((project, Vec::new()));
            }
        }
        return Err("Partial or ambiguous previous copy left unchanged. Import manually.");
    }
    if !direct_path(source, true) {
        return Err("Unavailable or linked source skipped.");
    }
    let result = super::import(
        source,
        destination.to_str().ok_or("Unsupported output path.")?,
    )
    .map_err(|_| "Unreadable, encrypted or unsupported draft. No original files changed.")?;
    Ok((result.project, result.notes))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> (tempfile::TempDir, AppDirs, PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let dirs = AppDirs::under(&tmp.path().join("profile"));
        let source = tmp.path().join("Source");
        fs::create_dir_all(source.join("Config")).unwrap();
        fs::create_dir_all(source.join("Projects/com.lveditor.draft")).unwrap();
        (tmp, dirs, source)
    }

    fn draft(source: &Path, name: &str, content: &str) -> PathBuf {
        let folder = source.join("Projects/com.lveditor.draft").join(name);
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("draft_content.json"), content).unwrap();
        folder
    }

    const EDIT: &str = r#"{"materials":{"texts":[{"id":"text","text":"A fictional project"}]},"tracks":[{"type":"text","segments":[{"material_id":"text","target_timerange":{"start":0,"duration":1000000}}]}]}"#;

    #[test]
    fn settings_are_allowlisted_and_never_replace_an_existing_profile() {
        let (_tmp, dirs, source) = fixture();
        let config = source.join("Config");
        fs::write(config.join("globalSetting"),"[General]\nhardwareEncodeEnable=false\nhardwareDecodeEnable=true\nfpsNumerator=60000\nfpsDenominator=1001\nimageDefaultSecondDuration=2.5\nisDropFrame=true\nother=ignored\n[Other]\nhardwareDecodeEnable=false\n").unwrap();
        fs::write(config.join("language_setting"), "[General]\ngroup=fr\n").unwrap();
        let mut pass = Pass::claim(&dirs, vec![source.clone()]).unwrap();
        assert_eq!(pass.settings.rate, Some((60000, 1001)));
        assert_eq!(pass.settings.still_ms, Some(2500));
        assert_eq!(pass.settings.language.as_deref(), Some("fr"));
        assert_eq!(pass.settings.decode, Some(true));
        assert_eq!(pass.settings.encode, Some(false));
        assert_eq!(pass.settings.drop_frame, Some(true));
        assert!(Pass::claim(&dirs, vec![source.clone()]).is_none());
        let file = dirs.config.join("settings.json");
        fs::write(&file, b"existing").unwrap();
        pass.seed(b"replacement", vec!["sample"]).unwrap();
        assert_eq!(fs::read(file).unwrap(), b"existing");
        let existing = AppDirs::under(&_tmp.path().join("existing"));
        fs::create_dir_all(&existing.config).unwrap();
        fs::write(existing.config.join("settings.json"), b"{}").unwrap();
        assert!(Pass::claim(&existing, vec![source]).is_none());
    }

    #[test]
    fn imports_more_than_forty_once_and_reports_unsupported_edits() {
        let (_tmp, dirs, source) = fixture();
        for i in 0..42 {
            draft(&source, &format!("Draft {i}"), EDIT);
        }
        draft(&source, "Opaque", "unreadable");
        draft(&source, ".backup", EDIT);
        let pass = Pass::claim(&dirs, vec![source.clone(), source.clone()])
            .unwrap()
            .scan()
            .unwrap();
        assert_eq!(pass.count(), 43);
        let report = pass.run(&AtomicBool::new(false), |_, _| {}).unwrap();
        assert_eq!(report.imported, 42);
        let recent = projects::recents(&dirs.config);
        assert_eq!(recent.len(), 42);
        assert!(recent.iter().all(|r| r.present));
        projects::remember(&dirs.config, &recent[0].info).unwrap();
        assert_eq!(projects::recents(&dirs.config).len(), 42);
        let text = fs::read_to_string(report.report).unwrap();
        assert!(text.contains("Opaque") && text.contains("unsupported draft"));
        assert!(Pass::claim(&dirs, vec![source.clone()]).is_none());
        let first = source.join("Projects/com.lveditor.draft/Draft 0");
        assert_eq!(
            fs::read_to_string(first.join("draft_content.json")).unwrap(),
            EDIT
        );
        assert_eq!(fs::read_dir(first).unwrap().count(), 1);
    }

    #[test]
    fn interruption_reuses_previous_copy_and_stop_preserves_it() {
        let (_tmp, dirs, source) = fixture();
        let first = draft(&source, "A", EDIT);
        draft(&source, "B", EDIT);
        let pass = Pass::claim(&dirs, vec![source.clone()]).unwrap();
        let target = dirs.data.join("CapCut imports");
        fs::create_dir_all(&target).unwrap();
        let (project, _) = copy(&first, &target).unwrap();
        let saved = crate::session::document_path(Path::new(&project.path));
        let before = fs::read(&saved).unwrap();
        // Simulate a process exit after saving the project but before indexing it.
        drop(pass);
        let pass = Pass::claim(&dirs, vec![source.clone()])
            .unwrap()
            .scan()
            .unwrap();
        let stop = AtomicBool::new(false);
        let report = pass
            .run(&stop, |_, _| stop.store(true, Ordering::Release))
            .unwrap();
        assert!(report.stopped);
        assert_eq!(report.imported, 1);
        let recent = projects::recents(&dirs.config);
        assert_eq!(recent.len(), 1);
        assert_eq!(recent[0].info.path, project.path);
        assert_eq!(fs::read(saved).unwrap(), before);
        projects::move_reference(&dirs.config, &project.path, false).unwrap();
        projects::add_imports(&dirs.config, &[project]).unwrap();
        assert!(projects::recents(&dirs.config).is_empty());
        assert!(Pass::claim(&dirs, vec![source]).is_none());
    }

    #[test]
    fn skip_and_corrupt_library_leave_all_existing_files_alone() {
        let (_tmp, dirs, source) = fixture();
        draft(&source, "A", EDIT);
        let pass = Pass::claim(&dirs, vec![source.clone()])
            .unwrap()
            .scan()
            .unwrap();
        let report = pass
            .run(&AtomicBool::new(true), |_, _| panic!("skipped"))
            .unwrap();
        assert!(report.stopped);
        assert_eq!(report.imported, 0);
        assert!(projects::recents(&dirs.config).is_empty());
        let damaged = AppDirs::under(&_tmp.path().join("other"));
        let pass = Pass::claim(&damaged, vec![source]).unwrap().scan().unwrap();
        let file = damaged.config.join("recents.json");
        fs::write(&file, b"unreadable").unwrap();
        assert!(pass.run(&AtomicBool::new(false), |_, _| {}).is_err());
        assert_eq!(fs::read(file).unwrap(), b"unreadable");
    }
}
