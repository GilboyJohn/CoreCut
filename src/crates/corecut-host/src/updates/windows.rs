// SPDX-License-Identifier: AGPL-3.0-or-later
//! Windows updates come only from stable releases of this repository.
//! The old process never runs the installer or replaces an application file.

use super::{Package, REPO, Version, download_package, get_text};
use corecut_core::Halt;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};

const TRANSFER: &str = include_str!("../../../../../studio/windows/transfer.ps1");
const UPDATE: &str = include_str!("../../../../../studio/windows/update.ps1");
const MAX_SETUP_BYTES: u64 = 2_147_483_648;

/// Store packages are updated by Windows. They cannot run the standalone installer.
pub const STORE_UPDATE_HINT: &str = "Open Microsoft Store and select Library to update CoreCut.";

fn require_standalone() -> Result<(), String> {
    if crate::dirs::store_managed() {
        return Err(STORE_UPDATE_HINT.into());
    }
    Ok(())
}

/// A package checked by both the Rust downloader and Windows. Its fields are
/// private so a path or URL supplied by any other caller cannot start setup.
#[derive(Clone, Debug)]
pub struct Verified {
    path: PathBuf,
    sha256: String,
    version: Version,
}

pub(super) fn package(json: &str, version: Version, current: Version) -> Result<Package, String> {
    let data: serde_json::Value = serde_json::from_str(json).map_err(|e| e.to_string())?;
    let tag = version.tag();
    if version <= current
        || data["tag_name"] != tag
        || data["draft"] != false
        || data["prerelease"] != false
    {
        return Err("Expected a newer, published stable CoreCut release.".into());
    }
    let file = format!("CoreCut-{version}-Windows-x64-Setup.exe");
    let url = format!("https://github.com/{REPO}/releases/download/{tag}/{file}");
    let mut assets = data["assets"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|a| a["name"] == file);
    let asset = assets.next().ok_or("This release has no Windows setup.")?;
    let bytes = asset["size"].as_u64().unwrap_or(0);
    let digest = asset["digest"]
        .as_str()
        .and_then(|d| d.strip_prefix("sha256:"))
        .unwrap_or_default();
    if assets.next().is_some()
        || asset["state"] != "uploaded"
        || asset["browser_download_url"] != url
        || !(1..=MAX_SETUP_BYTES).contains(&bytes)
        || digest.len() != 64
        || !digest.bytes().all(|c| c.is_ascii_hexdigit())
    {
        return Err("The Windows release asset or its SHA-256 digest is invalid.".into());
    }
    Ok(Package {
        file,
        url,
        bytes,
        sha256: digest.to_ascii_lowercase(),
    })
}

/// This exception affects only the download UI in the unsigned 0.2.22 build.
/// A download can never produce a Verified handle or call after_save.
pub fn manual_download() -> bool {
    cfg!(all(target_os = "windows", target_arch = "x86_64"))
        && !crate::dirs::store_managed()
        && Version::current() == Version::new(0, 2, 22)
}

/// The result of acquiring a Windows update.
#[derive(Clone, Debug)]
pub enum Prepared {
    /// Verified download for the user to inspect in Explorer and install by hand.
    Manual(PathBuf),
    /// Publisher-verified package for the signed update flow.
    Signed(Verified),
}

/// Acquire the selected stable update without launching a program.
pub fn acquire(
    version: Version,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(u64, u64),
) -> Result<Prepared, Halt> {
    require_standalone().map_err(Halt::Failed)?;
    if !manual_download() {
        return prepare(version, cancel, progress).map(Prepared::Signed);
    }
    if cancel.load(Ordering::Relaxed) {
        return Err(Halt::Cancelled);
    }
    let setup = release_asset(version)?;
    let mut path = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .ok_or_else(|| Halt::Failed("Windows local application data is unavailable.".into()))?;
    path.push("CoreCutUpdates");
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    let folder = new_folder(path)?;
    let result = download_manual(setup, &folder, cancel, progress);
    if result.is_err() {
        let _ = std::fs::remove_dir(&folder);
    }
    result.map(Prepared::Manual)
}

fn download_manual(
    mut setup: Package,
    folder: &std::path::Path,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(u64, u64),
) -> Result<PathBuf, Halt> {
    let done = folder.join(&setup.file);
    // Only expose an .exe after the exact length, SHA-256 and internet zone
    // marker have succeeded. Retain Windows' normal downloaded-file warnings.
    setup.file.push_str(".download");
    let staged = download_package(&setup, folder, cancel, progress).inspect_err(|_| {
        // The transfer helper keeps partial downloads for resumable models.
        // Each installer attempt has its own directory and cannot reuse them.
        let _ = std::fs::remove_file(folder.join(format!("{}.part", setup.file)));
    })?;
    // The transfer helper coalesces progress every 2 MiB. Always signal
    // completion after verification, before exposing the executable.
    progress(setup.bytes, setup.bytes);
    let result = (|| {
        if cancel.load(Ordering::Relaxed) {
            return Err(Halt::Cancelled);
        }
        let mut stream = staged.as_os_str().to_owned();
        stream.push(":Zone.Identifier");
        std::fs::write(stream, b"[ZoneTransfer]\r\nZoneId=3\r\n").map_err(|e| e.to_string())?;
        std::fs::rename(&staged, &done).map_err(|e| e.to_string())?;
        Ok(done)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(staged);
    }
    result
}

fn helper(update: Option<&Verified>, action: &'static str) -> Result<Command, String> {
    // Also covers direct prepare() calls and the final post-save handoff.
    require_standalone()?;
    if !cfg!(all(target_os = "windows", target_arch = "x86_64")) {
        return Err("The Windows x64 updater is unavailable.".into());
    }
    let root = std::env::var_os("SystemRoot")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .ok_or("Windows system directory is unavailable.")?;
    let program = root.join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let mut cmd = Command::new(program);
    // Only compiled-in code. Never put a path, version or network response
    // inside a command string, and do not override a PowerShell policy.
    cmd.args(["-NoProfile", "-NonInteractive", "-Command"])
        .arg(format!(
            "{TRANSFER}\n{UPDATE}\n$ErrorActionPreference='Stop'\n{action}"
        ))
        .env(
            "CORECUT_OLD_EXE",
            std::env::current_exe().map_err(|e| e.to_string())?,
        )
        .env("CORECUT_OLD_VERSION", Version::current().to_string())
        .env("CORECUT_PARENT_PID", std::process::id().to_string())
        .env_remove("CORECUT_NEW_SETUP")
        .env_remove("PSModulePath")
        .current_dir(root.join("System32"))
        .stdin(Stdio::null());
    if let Some(verified) = update {
        cmd.env("CORECUT_NEW_SETUP", &verified.path)
            .env("CORECUT_NEW_SHA256", &verified.sha256)
            .env("CORECUT_NEW_VERSION", verified.version.to_string());
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    Ok(cmd)
}

fn check(update: Option<&Verified>) -> Result<(), String> {
    let result = helper(update, "try { [void](Confirm-CoreCutPackage) } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }")?
        .output().map_err(|e|e.to_string())?;
    if !result.status.success() {
        return Err(String::from_utf8_lossy(&result.stderr)
            .trim()
            .chars()
            .take(320)
            .collect());
    }
    Ok(())
}

/// Verify the running publisher before making a large download. Always use
/// a fresh directory outside the application and its portable user profile.
pub fn prepare(
    version: Version,
    cancel: &AtomicBool,
    progress: &mut dyn FnMut(u64, u64),
) -> Result<Verified, Halt> {
    check(None).map_err(Halt::Failed)?;
    if cancel.load(Ordering::Relaxed) {
        return Err(Halt::Cancelled);
    }
    let setup = release_asset(version)?;
    let folder = new_folder(std::env::temp_dir())?;
    let path = download_package(&setup, &folder, cancel, progress)?;
    let verified = Verified {
        path,
        sha256: setup.sha256,
        version,
    };
    if cancel.load(Ordering::Relaxed) {
        return Err(Halt::Cancelled);
    }
    check(Some(&verified)).map_err(Halt::Failed)?;
    Ok(verified)
}

fn release_asset(version: Version) -> Result<Package, Halt> {
    let api = format!(
        "https://api.github.com/repos/{REPO}/releases/tags/{}",
        version.tag()
    );
    package(
        &get_text(&api).map_err(Halt::Failed)?,
        version,
        Version::current(),
    )
    .map_err(Halt::Failed)
}

fn new_folder(parent: PathBuf) -> Result<PathBuf, Halt> {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let folder = parent.join(format!("CoreCut-update-{}-{stamp}", std::process::id()));
    std::fs::create_dir(&folder).map_err(|e| e.to_string())?;
    Ok(folder)
}

impl Verified {
    /// Called only after the project save succeeds. The helper rechecks
    /// signatures and the pinned setup bytes, then waits for this process.
    pub fn after_save(self) -> Result<(), String> {
        helper(Some(&self), "try { Invoke-CoreCutUpdate } catch { Add-Type -AssemblyName System.Windows.Forms; [void][System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'CoreCut update'); exit 1 }")?
            .stdout(Stdio::null()).stderr(Stdio::null()).spawn().map(|_|()).map_err(|e|e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn store_build_refuses_standalone_setup_before_any_download_or_handoff() {
        if !crate::dirs::store_managed() {
            assert!(require_standalone().is_ok());
            assert_eq!(
                manual_download(),
                cfg!(all(windows, target_arch = "x86_64"))
                    && Version::current() == Version::new(0, 2, 22)
            );
            return;
        }
        assert!(!manual_download());
        let cancel = AtomicBool::new(true);
        let version = Version::new(1, 0, 0);
        fn progress(_: u64, _: u64) {
            panic!("Store builds cannot download setup");
        }
        assert!(matches!(
            acquire(version, &cancel, &mut progress),
            Err(Halt::Failed(reason)) if reason == STORE_UPDATE_HINT
        ));
        assert!(matches!(
            prepare(version, &cancel, &mut progress),
            Err(Halt::Failed(reason)) if reason == STORE_UPDATE_HINT
        ));
        assert_eq!(helper(None, "").unwrap_err(), STORE_UPDATE_HINT);
    }

    #[test]
    fn incomplete_windows_releases_do_not_prompt() {
        let old = Version::new(0, 2, 20);
        let newer = Version::new(0, 2, 21);
        let file = "CoreCut-0.2.21-Windows-x64-Setup.exe";
        let asset = json!({"name":file,"size":123,"state":"uploaded","digest":format!("sha256:{}","b".repeat(64)),
            "browser_download_url":format!("https://github.com/{REPO}/releases/download/v0.2.21/{file}")});
        let ready = json!({"tag_name":"v0.2.21","draft":false,"prerelease":false,"assets":[asset]});
        let feed = json!([{"tag_name":"v0.2.22","draft":false,"prerelease":false,"assets":[]},
            {"tag_name":"mobile-v0.1.19","draft":false,"prerelease":true}, ready]);
        let releases = super::super::windows_releases(&feed.to_string(), old).unwrap();
        assert_eq!(releases.len(), 1);
        assert_eq!(releases[0].version, newer);
    }

    #[cfg(windows)]
    #[test]
    fn manual_download_checks_bytes_and_marks_the_file_without_running_it() {
        use std::io::{Read, Write};
        const DIGEST: &str = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        let temp = tempfile::tempdir().unwrap();
        for (bytes, hash, cancel_at_end, good) in [
            (3, DIGEST, false, true),
            (4, DIGEST, false, false),
            (3, "wrong", false, false),
            (3, DIGEST, true, false),
        ] {
            let folder = new_folder(temp.path().into()).unwrap();
            let addr = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            let fake = Package {
                file: "test-setup.exe".into(),
                url: format!("http://{}/setup", addr.local_addr().unwrap()),
                bytes,
                sha256: hash.into(),
            };
            let server = std::thread::spawn(move || {
                let (mut client, _) = addr.accept().unwrap();
                let mut input = [0; 4096];
                let _ = client.read(&mut input);
                client
                    .write_all(
                        b"HTTP/1.1 200 OK\r\nContent-Length: 3\r\nConnection: close\r\n\r\nabc",
                    )
                    .unwrap();
            });
            let cancel = AtomicBool::new(false);
            let result = download_manual(fake, &folder, &cancel, &mut |done, _| {
                if cancel_at_end && done == 3 {
                    cancel.store(true, Ordering::Relaxed);
                }
            });
            assert_eq!(
                result.is_ok(),
                good,
                "{bytes} {hash} {cancel_at_end} {result:?}"
            );
            if cancel_at_end {
                assert!(matches!(&result, Err(Halt::Cancelled)));
            }
            if !good {
                assert_eq!(folder.read_dir().unwrap().count(), 0);
            }
            assert_eq!(folder.join("test-setup.exe").exists(), good);
            if let Ok(file) = result {
                assert_eq!(std::fs::read(&file).unwrap(), b"abc");
                assert!(
                    std::fs::read_to_string(format!("{}:Zone.Identifier", file.display()))
                        .unwrap()
                        .contains("ZoneId=3")
                );
            }
            server.join().unwrap();
        }
    }

    #[test]
    fn windows_accepts_only_one_exact_uploaded_asset_on_a_new_stable_release() {
        let old = Version::new(1, 0, 0);
        let new = Version::new(1, 0, 1);
        let file = "CoreCut-1.0.1-Windows-x64-Setup.exe";
        let asset = json!({"name":file,"size":123,"state":"uploaded","digest":format!("sha256:{}","a".repeat(64)),
            "browser_download_url":format!("https://github.com/{REPO}/releases/download/v1.0.1/{file}")});
        let input = json!({"tag_name":"v1.0.1","draft":false,"prerelease":false,"assets":[asset]});
        assert_eq!(package(&input.to_string(), new, old).unwrap().file, file);
        assert!(package(&input.to_string(), new, new).is_err());
        for (field, bad) in [
            ("draft", json!(true)),
            ("prerelease", json!(true)),
            ("draft", json!(null)),
            ("tag_name", json!("v0.2.10")),
            ("assets", json!([asset, asset])),
        ] {
            let mut test = input.clone();
            test[field] = bad;
            assert!(package(&test.to_string(), new, old).is_err());
        }
        for (field, bad) in [
            ("size", json!(0)),
            ("size", json!(MAX_SETUP_BYTES + 1)),
            ("digest", json!("sha256:bad")),
            ("state", json!("open")),
            ("name", json!("../setup.exe")),
            (
                "browser_download_url",
                json!("https://example.invalid/download"),
            ),
        ] {
            let mut test = input.clone();
            test["assets"][0][field] = bad;
            assert!(package(&test.to_string(), new, old).is_err());
        }
    }
}
