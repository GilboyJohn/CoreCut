// SPDX-License-Identifier: AGPL-3.0-or-later
//! Invitation-only LAN sharing. A session lives only as long as its owner,
//! serves one saved project and never accepts writes to the sender's files.

mod project;
#[cfg(test)]
mod tests;
mod transfer;
mod wire;

use std::io::{self, ErrorKind};
use std::net::{IpAddr, Ipv4Addr, Shutdown, SocketAddrV4, TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::{
    Arc, Mutex, Weak,
    atomic::{AtomicBool, Ordering},
};
use std::thread;
use std::time::{Duration, Instant};

use anyhow::{Context, Result, ensure};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD as BASE64};

const LIFETIME: Duration = Duration::from_secs(3600);
const TIMEOUT: Duration = Duration::from_secs(20);
const PEERS: usize = 6;
#[cfg(not(test))]
const POLL: Duration = Duration::from_secs(5);
#[cfg(test)]
const POLL: Duration = Duration::from_millis(200);

/// A snapshot safe for the UI. It deliberately contains no invitation.
#[derive(Clone, Default, PartialEq)]
pub struct Status {
    /// True while preparing, listening, following or downloading.
    pub active: bool,
    /// Whether the sender has a complete first snapshot.
    pub ready: bool,
    /// Either progress in [0,1], or None while waiting.
    pub progress: Option<f32>,
    /// Failure or user-actionable status. Contains no peer-supplied messages.
    pub error: Option<String>,
    /// Most recent complete local project folder.
    pub latest: Option<PathBuf>,
    /// Completed transfers or received revisions.
    pub completed: u32,
    /// Linked media count in the latest version.
    pub files: usize,
    /// Combined size of these media files in bytes.
    pub bytes: u64,
    /// Seconds until the local session is stopped.
    pub remaining: u64,
}

struct Control {
    stop: AtomicBool,
    until: Instant,
    state: Mutex<Status>,
    sockets: Mutex<Vec<Weak<TcpStream>>>,
}

impl Control {
    fn new() -> Arc<Self> {
        Arc::new(Self {
            stop: AtomicBool::new(false),
            until: Instant::now() + LIFETIME,
            state: Mutex::new(Status {
                active: true,
                ..Status::default()
            }),
            sockets: Mutex::new(Vec::new()),
        })
    }

    fn check(&self) -> Result<()> {
        ensure!(!self.stop.load(Ordering::Acquire), "Sharing stopped");
        ensure!(
            Instant::now() < self.until,
            "Session expired. Start again with a fresh invite."
        );
        Ok(())
    }

    fn pause(&self, length: Duration) -> Result<()> {
        let end = Instant::now() + length;
        while let Some(remaining) = end.checked_duration_since(Instant::now()) {
            self.check()?;
            thread::sleep(remaining.min(Duration::from_millis(100)));
        }
        self.check()
    }

    fn update(&self, change: impl FnOnce(&mut Status)) {
        let mut state = self.state.lock().unwrap();
        if !self.stop.load(Ordering::Acquire) {
            change(&mut state);
        }
    }

    fn track(&self, stream: &TcpStream) -> Result<Arc<TcpStream>> {
        // A Windows accept inherits the listener's nonblocking mode. Each
        // connection runs on its own worker and needs blocking, timed reads.
        stream.set_nonblocking(false)?;
        stream.set_read_timeout(Some(TIMEOUT))?;
        stream.set_write_timeout(Some(TIMEOUT))?;
        stream.set_nodelay(true)?;
        let socket = Arc::new(stream.try_clone()?);
        let mut sockets = self.sockets.lock().unwrap();
        self.check()?;
        sockets.retain(|s| s.strong_count() > 0);
        sockets.push(Arc::downgrade(&socket));
        Ok(socket)
    }

    fn finish(&self, error: Option<String>) {
        if self.stop.swap(true, Ordering::AcqRel) {
            return;
        }
        for stream in self
            .sockets
            .lock()
            .unwrap()
            .iter()
            .filter_map(Weak::upgrade)
        {
            let _ = stream.shutdown(Shutdown::Both);
        }
        let mut state = self.state.lock().unwrap();
        state.active = false;
        state.ready = false;
        state.progress = None;
        state.error = error;
    }
}

fn private(ip: Ipv4Addr) -> bool {
    ip.is_private() || ip.is_link_local() || (cfg!(test) && ip == Ipv4Addr::LOCALHOST)
}

/// Active IPv4 choices for the sender. Opening the sheet starts no listener.
pub fn addresses() -> Vec<Ipv4Addr> {
    let mut ips = if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|interface| match interface.ip() {
            IpAddr::V4(ip) if private(ip) && interface.is_oper_up() => Some(ip),
            _ => None,
        })
        .collect::<Vec<_>>();
    ips.sort_by_key(|ip| (ip.is_link_local(), *ip));
    ips.dedup();
    ips
}

struct Invite {
    endpoint: SocketAddrV4,
    key: [u8; 32],
}

impl Invite {
    fn encode(&self) -> String {
        format!("CC1-{}-{}", self.endpoint, BASE64.encode(self.key))
    }

    fn parse(text: &str) -> Option<Self> {
        let (addr, secret) = text.trim().strip_prefix("CC1-")?.split_once('-')?;
        if addr.len() > 21 || secret.len() != 43 {
            return None;
        }
        let endpoint: SocketAddrV4 = addr.parse().ok()?;
        if !private(*endpoint.ip()) || endpoint.port() < 1024 {
            return None;
        }
        let key = BASE64.decode(secret).ok()?.try_into().ok()?;
        Some(Self { endpoint, key })
    }
}

/// One temporary sharing or receiving session. Dropping it revokes the invite.
pub struct Session {
    control: Arc<Control>,
    invite: Option<Invite>,
}

impl Session {
    /// Start sharing only this project on the selected local interface.
    /// The editor supplies its ordinary ordered save before the first snapshot.
    pub fn share(
        root: PathBuf,
        address: Ipv4Addr,
        save: impl FnOnce() -> Result<(), String> + Send + 'static,
    ) -> Result<Self> {
        ensure!(private(address), "Select a private network address.");
        let listener =
            TcpListener::bind((address, 0)).context("Could not listen on this address.")?;
        listener.set_nonblocking(true)?;
        let endpoint = SocketAddrV4::new(address, listener.local_addr()?.port());
        let mut key = [0; 32];
        getrandom::fill(&mut key).map_err(|_| anyhow::anyhow!("Could not create an invite."))?;
        let invite = Invite { endpoint, key };
        let control = Control::new();
        let task = control.clone();
        thread::Builder::new()
            .name("share-project".into())
            .spawn(move || {
                let result = save()
                    .map_err(anyhow::Error::msg)
                    .and_then(|()| serve(&task, listener, key, root));
                task.finish(result.err().map(|e| e.to_string()));
            })?;
        Ok(Self {
            control,
            invite: Some(invite),
        })
    }

    /// Obtain a new local copy. Following polls the same sender for later saves.
    pub fn receive(text: &str, destination: PathBuf, follow: bool) -> Result<Self> {
        let invite = Invite::parse(text)
            .context("Paste a complete CoreCut invite from a private network.")?;
        let control = Control::new();
        let task = control.clone();
        thread::Builder::new()
            .name("receive-project".into())
            .spawn(move || {
                let result = transfer::receive(&task, invite, destination, follow);
                task.finish(result.err().map(|e| e.to_string()));
            })?;
        Ok(Self {
            control,
            invite: None,
        })
    }

    /// Return the invitation only for an active sender ready to share.
    pub fn invite(&self) -> Option<String> {
        self.control.check().ok()?;
        if !self.control.state.lock().unwrap().ready {
            return None;
        }
        self.invite.as_ref().map(Invite::encode)
    }

    /// The latest status, suitable for UI polling.
    pub fn status(&self) -> Status {
        let mut status = self.control.state.lock().unwrap().clone();
        status.remaining = self
            .control
            .until
            .saturating_duration_since(Instant::now())
            .as_secs();
        status
    }

    /// Revoke the invite, wake pending socket operations and stop further updates.
    pub fn stop(&self) {
        self.control.finish(None);
    }
}

impl Drop for Session {
    fn drop(&mut self) {
        self.stop();
    }
}

fn serve(
    control: &Arc<Control>,
    listener: TcpListener,
    key: [u8; 32],
    root: PathBuf,
) -> Result<()> {
    let mut version = Arc::new(transfer::Version::prepare(control, &root, None)?);
    let mut refreshed = Instant::now();
    let mut clients: Vec<thread::JoinHandle<()>> = Vec::new();
    type Update = thread::JoinHandle<Result<Option<Arc<transfer::Version>>>>;
    let mut update: Option<Update> = None;
    loop {
        control.check()?;
        if update.as_ref().is_some_and(|task| task.is_finished()) {
            let result = update
                .take()
                .unwrap()
                .join()
                .map_err(|_| anyhow::anyhow!("Could not refresh this project."))??;
            if let Some(next) = result {
                version = next;
            }
            refreshed = Instant::now();
        }
        if update.is_none() && refreshed.elapsed() >= POLL {
            // Do not stall all connected computers while hashing newly imported
            // footage. They can still request the previous complete version.
            let (base, current, task) = (root.clone(), version.clone(), control.clone());
            update = Some(
                thread::Builder::new()
                    .name("share-index".into())
                    .spawn(move || {
                        if !current.changed(&base)? {
                            return Ok(None);
                        }
                        // The ordered save writes the edit and then its settings. Allow
                        // that pair to settle if polling landed in the middle of a save.
                        task.pause(Duration::from_millis(150))?;
                        let next = transfer::Version::prepare(&task, &base, Some(&current))
                            .or_else(|_| {
                                task.pause(Duration::from_millis(400))?;
                                transfer::Version::prepare(&task, &base, Some(&current))
                            })?;
                        Ok(Some(Arc::new(next)))
                    })?,
            );
        }
        clients.retain(|t| !t.is_finished());
        match listener.accept() {
            Ok((stream, peer))
                if clients.len() < PEERS && matches!(peer.ip(), IpAddr::V4(ip) if private(ip)) =>
            {
                let current = version.clone();
                let task = control.clone();
                clients.push(thread::Builder::new().name("share-reader".into()).spawn(
                    move || {
                        if let Ok(_socket) = task.track(&stream)
                            && let Ok(mut channel) = wire::accept(stream, &key)
                            && let Ok(true) = current.send(&task, &mut channel)
                        {
                            task.update(|s| s.completed += 1);
                        }
                    },
                )?);
            }
            Ok(_) => { /* Drop excess or non-local connections. */ }
            Err(e) if e.kind() == ErrorKind::WouldBlock => {}
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e.into()),
        }
        control.pause(Duration::from_millis(50))?;
    }
}
