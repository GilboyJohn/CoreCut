// SPDX-License-Identifier: AGPL-3.0-or-later
//! One pull per connection. The only things a receiver may request are the
//! announced items of this exact snapshot. No peer ever sends a file path.

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime};

use anyhow::{Context, Result, ensure};
use sha2::{Digest, Sha256};
use tempfile::Builder;

use crate::{Control, Invite, POLL, project, wire};

type Hash = [u8; 32];
const CAP: u64 = 256 * 1024 * 1024 * 1024;
const RESERVE: u64 = 512 * 1024 * 1024;
const BUFFER: usize = 256 * 1024;
const POLL_BYTES: u64 = 16 * 1024 * 1024;
const SETTINGS: [&str; 3] = ["corecut.json", "wolfcut.json", "project.corecut"];

#[derive(Clone, Copy, Eq, PartialEq)]
struct Stamp(u64, SystemTime);

fn stamp(path: &Path) -> Result<Option<Stamp>> {
    let Some(metadata) = project::inspect(path)? else {
        return Ok(None);
    };
    ensure!(metadata.is_file(), "Expected a regular file.");
    Ok(Some(Stamp(metadata.len(), metadata.modified()?)))
}

// A same-size save on a coarse filesystem can retain its old mtime.
type Settings = Vec<Option<Hash>>;
fn settings(root: &Path) -> Result<Settings> {
    let mut left = project::LIMIT;
    SETTINGS
        .iter()
        .map(|name| {
            Ok(project::read(&root.join(name), &mut left)?
                .map(|bytes| Sha256::digest(bytes).into()))
        })
        .collect()
}

fn hash_file(control: &Control, path: &Path, size: u64, start: u64, total: u64) -> Result<Hash> {
    let mut file = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0; BUFFER];
    let mut read = 0;
    while read < size {
        control.check()?;
        let n = (size - read).min(BUFFER as u64) as usize;
        file.read_exact(&mut buf[..n])?;
        hasher.update(&buf[..n]);
        read += n as u64;
        if total > 0 {
            control.update(|s| s.progress = Some((start + read) as f32 / total as f32));
        }
    }
    Ok(hasher.finalize().into())
}

struct Asset {
    path: PathBuf,
    stamp: Stamp,
    hash: Hash,
}

// Only the background indexer touches this cursor. Readers of a published
// snapshot never wait for a media read, and no file stays open between polls.
#[derive(Default)]
struct Scan {
    next: usize,
    offset: u64,
    hash: Sha256,
}

impl Scan {
    fn advance(&mut self, control: &Control, assets: &[Asset], mut budget: u64) -> Result<bool> {
        let mut buffer = vec![0; BUFFER];
        while self.next < assets.len() && budget > 0 {
            control.check()?;
            let asset = &assets[self.next];
            let mut file = File::open(&asset.path)?;
            if self.offset != 0 {
                file.seek(SeekFrom::Start(self.offset))?;
            }
            while self.offset < asset.stamp.0 {
                if budget == 0 {
                    return Ok(false);
                }
                control.check()?;
                let n = (asset.stamp.0 - self.offset).min(budget).min(BUFFER as u64);
                let bytes = &mut buffer[..n as usize];
                file.read_exact(bytes)?;
                self.hash.update(&*bytes);
                self.offset += n;
                budget -= n;
            }
            let hash: Hash = std::mem::take(&mut self.hash).finalize().into();
            self.offset = 0;
            self.next += 1;
            if hash != asset.hash {
                return Ok(true);
            }
        }
        // Do not spend spare budget re-reading a short project.
        if self.next == assets.len() {
            self.next = 0;
        }
        Ok(false)
    }
}

pub(super) struct Version {
    scan: Mutex<Scan>,
    settings: Settings,
    assets: Vec<Asset>,
    revision: Hash,
    header: Vec<u8>,
}

impl Version {
    pub(super) fn changed(&self, control: &Control, root: &Path) -> Result<bool> {
        control.check()?;
        if settings(root)? != self.settings {
            return Ok(true);
        }
        // Check every stamp first so a large file cannot delay detection of
        // a save, a missing link, or a size change elsewhere in the project.
        for asset in &self.assets {
            control.check()?;
            if stamp(&asset.path)? != Some(asset.stamp) {
                return Ok(true);
            }
        }
        self.scan
            .lock()
            .unwrap()
            .advance(control, &self.assets, POLL_BYTES)
    }

    pub(super) fn prepare(control: &Control, root: &Path) -> Result<Self> {
        let before = settings(root)?;
        let (manifest, paths) = project::pack(root)?;
        ensure!(
            settings(root)? == before,
            "The project was saved again. Try sharing after the save finishes."
        );
        ensure!(
            paths.len() <= project::MAX_MEDIA,
            "Too many linked media files."
        );
        let mut total = 0_u64;
        let mut assets = Vec::new();
        for path in paths {
            control.check()?;
            let stamp = stamp(&path)?.context("A linked file is missing.")?;
            total = total
                .checked_add(stamp.0)
                .filter(|n| *n <= CAP)
                .context("Project media exceeds 256 GiB.")?;
            assets.push(Asset {
                path,
                stamp,
                hash: [0; 32],
            });
        }

        // Network byte order. The revision covers the length-prefixed document
        // and the ordered list of (file length, SHA-256) pairs.
        let mut header = Vec::new();
        header.extend((manifest.len() as u32).to_be_bytes());
        header.extend(&manifest);
        header.extend((assets.len() as u32).to_be_bytes());
        let mut done = 0;
        for asset in &mut assets {
            control.check()?;
            // Metadata cannot prove content equality: the scan may have just
            // found a replacement that preserved both size and timestamp.
            asset.hash = hash_file(control, &asset.path, asset.stamp.0, done, total)?;
            done += asset.stamp.0;
            header.extend(asset.stamp.0.to_be_bytes());
            header.extend(asset.hash);
        }
        ensure!(
            settings(root)? == before,
            "The timeline changed during indexing."
        );
        for asset in &assets {
            ensure!(
                stamp(&asset.path)? == Some(asset.stamp),
                "Media changed during indexing."
            );
        }
        let version = Self {
            scan: Mutex::default(),
            settings: before,
            assets,
            revision: Sha256::digest(&header).into(),
            header,
        };
        control.update(|s| {
            s.ready = true;
            s.progress = None;
            s.files = version.assets.len();
            s.bytes = total;
        });
        Ok(version)
    }

    pub(super) fn send(&self, control: &Control, channel: &mut wire::Channel) -> Result<bool> {
        let mut prior = [0; 32];
        channel.read_exact(&mut prior)?;
        control.check()?;
        channel.write_all(&self.revision)?;
        if prior == self.revision {
            return Ok(false);
        }
        channel.write_all(&self.header)?;
        let mut wanted = vec![0; self.assets.len()];
        channel.read_exact(&mut wanted)?;
        let mut buffer = vec![0; BUFFER];
        for (flag, asset) in wanted.into_iter().zip(&self.assets) {
            if flag == 0 {
                continue;
            }
            ensure!(flag == 1, "Invalid request.");
            control.check()?;
            project::validate_media(&asset.path)?;
            ensure!(
                stamp(&asset.path)? == Some(asset.stamp),
                "Media changed during transfer."
            );
            let mut file = File::open(&asset.path)?;
            let mut left = asset.stamp.0;
            while left > 0 {
                control.check()?;
                let n = left.min(BUFFER as u64) as usize;
                file.read_exact(&mut buffer[..n])?;
                channel.write_all(&buffer[..n])?;
                left -= n as u64;
            }
        }
        // A completed transfer means the other computer published a project.
        let mut acknowledgement = [0; 32];
        channel.read_exact(&mut acknowledgement)?;
        Ok(acknowledgement == self.revision)
    }
}

#[cfg(windows)]
fn available(path: &Path) -> Result<u64> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let name: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
    let mut free = 0;
    // SAFETY: name is a live NUL-terminated directory and free is writable.
    // Both unused output parameters are optional.
    if unsafe {
        GetDiskFreeSpaceExW(
            name.as_ptr(),
            &mut free,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    } == 0
    {
        return Err(std::io::Error::last_os_error().into());
    }
    Ok(free)
}

#[cfg(unix)]
fn available(path: &Path) -> Result<u64> {
    let stat = rustix::fs::statvfs(path)?;
    Ok(stat.f_bavail.saturating_mul(stat.f_frsize))
}

fn read<const N: usize>(source: &mut impl Read) -> Result<[u8; N]> {
    let mut bytes = [0; N];
    source.read_exact(&mut bytes)?;
    Ok(bytes)
}

struct Inbox {
    root: PathBuf,
    revision: Hash,
    // Only media verified by this session may be reused.
    stored: HashMap<PathBuf, Stamp>,
    current: HashSet<PathBuf>,
    received: u64,
    number: u32,
}

impl Inbox {
    fn pull(&mut self, control: &Control, invite: &Invite) -> Result<()> {
        // Re-request the current manifest if a linked asset disappeared.
        // Never overwrite a locally modified file to repair another one.
        let mut prior = self.revision;
        for path in &self.current {
            control.check()?;
            if stamp(path)?.is_none() {
                prior = [0; 32];
                break;
            }
        }
        let socket =
            TcpStream::connect_timeout(&SocketAddr::V4(invite.endpoint), Duration::from_secs(6))
                .context(
                    "Cannot reach the sender. Check the address, network and sharing status.",
                )?;
        let _guard = control.track(&socket)?;
        let mut channel = wire::connect(socket, &invite.key)
            .context("Could not pair. Check the invite and ask the sender to keep sharing.")?;
        channel.write_all(&prior)?;
        let revision: Hash = read(&mut channel)?;
        if revision == prior {
            return Ok(());
        }
        self.install(control, &mut channel, revision)?;
        // A disconnect after durable local publication cannot undo that copy.
        let _ = channel.write_all(&revision);
        Ok(())
    }

    fn install(
        &mut self,
        control: &Control,
        input: &mut (impl Read + Write),
        revision: Hash,
    ) -> Result<()> {
        control.check()?;
        let bytes = read(input)?;
        let length = u32::from_be_bytes(bytes) as usize;
        ensure!(
            (1..=project::LIMIT).contains(&length),
            "Invalid project length."
        );
        let mut manifest = vec![0; length];
        input.read_exact(&mut manifest)?;
        let count_bytes = read(input)?;
        let count = u32::from_be_bytes(count_bytes) as usize;
        ensure!(count <= project::MAX_MEDIA, "Too many linked media files.");
        let mut digest = Sha256::new();
        digest.update(bytes);
        digest.update(&manifest);
        digest.update(count_bytes);
        let mut hashes = Vec::with_capacity(count);
        let mut sizes = Vec::with_capacity(count);
        let mut total = 0_u64;
        for _ in 0..count {
            let len = read(input)?;
            let size = u64::from_be_bytes(len);
            let hash: Hash = read(input)?;
            ensure!(
                (1..=CAP).contains(&size) && total + size <= CAP,
                "Project media exceeds the size limit."
            );
            total += size;
            sizes.push(size);
            hashes.push(hash);
            digest.update(len);
            digest.update(hash);
        }
        ensure!(
            Hash::from(digest.finalize()) == revision,
            "The project version could not be verified."
        );
        let media = self.root.join("Media");
        ensure!(
            project::inspect(&media)?.is_some_and(|m| m.is_dir()),
            "Choose a local folder."
        );
        let (settings, document, paths) = project::unpack(&manifest, &media, &hashes)?;
        let mut requested = HashSet::new();
        let mut wanted = Vec::with_capacity(count);
        let mut needed = 0;
        for (path, &size) in paths.iter().zip(&sizes) {
            if self.stored.contains_key(path) && stamp(path)?.is_none() {
                self.stored.remove(path);
            }
            let need = if let Some(prev) = self.stored.get(path) {
                ensure!(
                    prev.0 == size && stamp(path)? == Some(*prev),
                    "Local media changed. Receive into a new session to keep your edits."
                );
                false
            } else {
                requested.insert(path)
            };
            needed += if need { size } else { 0 };
            wanted.push(u8::from(need));
        }
        ensure!(
            self.received + needed <= CAP,
            "This session reached its 256 GiB transfer limit."
        );
        ensure!(
            available(&self.root)? >= needed + RESERVE,
            "Free up space in the destination and try again."
        );
        control.update(|s| {
            s.progress = Some(0.0);
            s.files = count;
            s.bytes = total;
        });
        input.write_all(&wanted)?;
        let mut done = 0;
        let mut buffer = vec![0; BUFFER];
        let mut pending = Vec::new();
        for ((path, &hash), (&size, flag)) in
            paths.iter().zip(&hashes).zip(sizes.iter().zip(wanted))
        {
            if flag == 0 {
                continue;
            }
            control.check()?;
            let ext = path
                .extension()
                .and_then(|s| s.to_str())
                .context("Missing media type.")?;
            let mut file = Builder::new()
                .prefix(".incoming-")
                .suffix(&format!(".{ext}"))
                .tempfile_in(&media)?;
            let mut digest = Sha256::new();
            let mut left = size;
            while left > 0 {
                control.check()?;
                let n = left.min(BUFFER as u64) as usize;
                input.read_exact(&mut buffer[..n])?;
                digest.update(&buffer[..n]);
                file.write_all(&buffer[..n])?;
                left -= n as u64;
                done += n as u64;
                control.update(|s| s.progress = Some(done as f32 / needed as f32));
            }
            ensure!(
                Hash::from(digest.finalize()) == hash,
                "A media file changed in transit. Try again."
            );
            file.as_file().sync_all()?;
            project::validate_media(file.path())?;
            pending.push((path, file.into_temp_path()));
        }
        control.check()?;
        for (path, file) in pending {
            file.persist_noclobber(path)
                .context("Could not save a new media file.")?;
            self.stored
                .insert(path.clone(), stamp(path)?.context("Missing saved media.")?);
        }
        self.received += needed;
        // No existing project is ever replaced. Keep media alongside all the
        // revisions and publish the settings file last so Open sees whole edits.
        let prefix = format!("Revision-{:03}-", self.number + 1);
        let project_dir = Builder::new().prefix(&prefix).tempdir_in(&self.root)?;
        let write = |name: &str, bytes: &[u8]| -> Result<()> {
            let mut file = File::create_new(project_dir.path().join(name))?;
            file.write_all(bytes)?;
            file.sync_all()?;
            Ok(())
        };
        if let Some(doc) = document {
            write("project.corecut", &doc)?;
        }
        control.check()?;
        write("corecut.json", &settings)?;
        self.current = paths.into_iter().collect();
        self.revision = revision;
        self.number += 1;
        let folder = project_dir.keep();
        control.update(|s| {
            s.latest = Some(folder);
            s.completed = self.number;
            s.progress = None;
        });
        Ok(())
    }
}

pub(super) fn receive(
    control: &Control,
    invite: Invite,
    destination: PathBuf,
    follow: bool,
) -> Result<()> {
    ensure!(
        project::inspect(&destination)?.is_some_and(|m| m.is_dir()),
        "Choose an existing local folder."
    );
    let group = Builder::new()
        .prefix("CoreCut-")
        .tempdir_in(destination)
        .context("Choose a writable folder on this computer.")?;
    let mut inbox = Inbox {
        root: group.path().to_owned(),
        revision: [0; 32],
        stored: HashMap::new(),
        current: HashSet::new(),
        received: 0,
        number: 0,
    };
    fs::create_dir(inbox.root.join("Media"))?;
    inbox.pull(control, &invite)?;
    ensure!(inbox.number > 0, "No project received.");
    // Keep the group permanently after the first successful download.
    let _ = group.keep();
    if !follow {
        return Ok(());
    }
    loop {
        control.pause(POLL)?;
        inbox.pull(control, &invite)?;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn replace_byte(path: &Path, at: u64) -> Result<()> {
        let modified = fs::metadata(path)?.modified()?;
        {
            let mut file = File::options().write(true).open(path)?;
            file.seek(SeekFrom::Start(at))?;
            file.write_all(&[29])?;
        }
        File::options()
            .write(true)
            .open(path)?
            .set_modified(modified)?;
        Ok(())
    }

    #[test]
    fn verification_resumes_across_budgets_and_visits_later_files() -> Result<()> {
        let temp = tempfile::tempdir()?;
        let control = Control::new();
        let mut assets = Vec::new();
        for (index, size) in [4, 4, 7, 2].into_iter().enumerate() {
            let path = temp.path().join(index.to_string());
            let bytes = vec![11; size];
            fs::write(&path, &bytes)?;
            assets.push(Asset {
                stamp: stamp(&path)?.unwrap(),
                path,
                hash: Sha256::digest(&bytes).into(),
            });
        }
        let mut scan = Scan::default();
        // Two files fit exactly. The next pass must not start at zero.
        assert!(!scan.advance(&control, &assets, 8)?);
        assert_eq!((scan.next, scan.offset), (2, 0));
        assert!(!scan.advance(&control, &assets, 8)?);
        assert_eq!((scan.next, scan.offset), (3, 1));
        assert!(!scan.advance(&control, &assets, 8)?);
        assert_eq!((scan.next, scan.offset), (0, 0));
        replace_byte(&assets[3].path, 1)?;
        assert!(!scan.advance(&control, &assets, 8)?);
        assert!(!scan.advance(&control, &assets, 8)?);
        assert!(scan.advance(&control, &assets, 8)?);
        Ok(())
    }

    #[test]
    fn same_size_large_replacement_changes_revision_without_a_timeline_save() -> Result<()> {
        let temp = tempfile::tempdir()?;
        let root = crate::tests::source(temp.path())?;
        let control = Control::new();
        let path = root.join("test.mp4");
        File::options()
            .write(true)
            .open(&path)?
            .set_len(POLL_BYTES + 42)?;
        let before = Version::prepare(&control, &root)?;
        assert!(!before.changed(&control, &root)?);
        assert_eq!(before.scan.lock().unwrap().offset, POLL_BYTES);
        replace_byte(&path, POLL_BYTES + 17)?;
        assert!(stamp(&path)? == Some(before.assets[0].stamp));
        assert!(before.changed(&control, &root)?);
        let after = Version::prepare(&control, &root)?;
        assert_ne!(before.revision, after.revision);
        assert_ne!(before.assets[0].hash, after.assets[0].hash);
        assert!(!after.changed(&control, &root)?);
        assert!(!after.changed(&control, &root)?);
        assert_eq!(after.scan.lock().unwrap().offset, 0);
        Ok(())
    }

    #[test]
    fn metadata_and_cancellation_preempt_a_partial_scan() -> Result<()> {
        let temp = tempfile::tempdir()?;
        let root = crate::tests::source(temp.path())?;
        let control = Control::new();
        let version = Version::prepare(&control, &root)?;
        assert!(
            !version
                .scan
                .lock()
                .unwrap()
                .advance(&control, &version.assets, 1)?
        );
        fs::remove_file(root.join("test.mp4"))?;
        assert!(version.changed(&control, &root)?);
        assert_eq!(version.scan.lock().unwrap().offset, 1);
        control.finish(None);
        assert!(version.changed(&control, &root).is_err());
        Ok(())
    }
}
