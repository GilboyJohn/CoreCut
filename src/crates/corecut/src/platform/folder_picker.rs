// SPDX-License-Identifier: AGPL-3.0-or-later

//! Folder choices for Export and Settings. Each open sheet owns one request.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Weak};

use crate::host;
use crate::studio::Studio;

#[derive(Default)]
pub(crate) struct FolderPicker {
    pending: Weak<AtomicBool>,
}

pub(crate) struct Request(Arc<AtomicBool>);

impl FolderPicker {
    // The dialog and its queued reply keep this token alive. Dismissing the
    // dialog or failing to start its thread drops it without a UI callback.
    fn begin(&mut self) -> Option<Request> {
        if self.pending.upgrade().is_some() {
            return None;
        }
        let request = Request(Arc::new(AtomicBool::new(true)));
        self.pending = Arc::downgrade(&request.0);
        Some(request)
    }

    pub(crate) fn owns(&self, request: &Request) -> bool {
        self.pending.ptr_eq(&Arc::downgrade(&request.0))
    }

    pub(crate) fn invalidate(&mut self) {
        // A slow directory lookup may not even have shown its dialog yet.
        if let Some(active) = self.pending.upgrade() {
            active.store(false, Ordering::Release);
        }
        self.pending = Weak::new();
    }

    pub(crate) fn choose(
        &mut self,
        title: String,
        current: String,
        then: impl FnOnce(&mut Studio, Request, String) + Send + 'static,
    ) {
        let Some(request) = self.begin() else {
            return;
        };
        let epoch = host::project_epoch();
        #[cfg(windows)]
        let active = Arc::clone(&request.0);
        let accept = move |studio: &mut Studio, folder| {
            if host::project_epoch() == epoch
                && let Some(path) = folder_path(folder)
            {
                then(studio, request, path);
            }
        };
        #[cfg(windows)]
        {
            use slint::ComponentHandle;
            use slint::winit_030::WinitWindowAccessor;
            // Capture just the native owner while on the UI thread. Even
            // finding the initial directory can stall on a disconnected
            // drive. Run that lookup and the entire blocking COM dialog on
            // their own thread, without tying up a playback or render lane.
            host::Shell::with(move |_, app| {
                let dialog = app
                    .window()
                    .with_winit_window(|window| rfd::FileDialog::new().set_parent(window))
                    .unwrap_or_default()
                    .set_title(title);
                if let Err(error) = run_picker(
                    move || {
                        let dialog = super::folder_dialog(dialog, &current);
                        if active.load(Ordering::Acquire) && host::project_epoch() == epoch {
                            dialog.pick_folder()
                        } else {
                            None
                        }
                    },
                    move |folder| host::on_ui(move |studio, _, _| accept(studio, folder)),
                ) {
                    log::warn!("folder picker: could not start dialog thread: {error}");
                }
            });
        }
        #[cfg(not(windows))]
        host::after_dialog(
            move || super::pick_folder(&title, &current),
            move |studio, _, _, folder| accept(studio, folder),
        );
    }
}

fn folder_path(folder: PathBuf) -> Option<String> {
    let path = folder.to_str()?;
    (folder.is_absolute() && !path.contains('\0')).then(|| path.to_owned())
}

#[cfg(any(windows, test))]
fn run_picker(
    ask: impl FnOnce() -> Option<PathBuf> + Send + 'static,
    then: impl FnOnce(PathBuf) + Send + 'static,
) -> std::io::Result<std::thread::JoinHandle<()>> {
    std::thread::Builder::new()
        .name("folder picker".into())
        .spawn(move || {
            if let Some(folder) = ask() {
                then(folder);
            }
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::Duration;

    #[test]
    fn a_blocked_folder_dialog_does_not_hold_the_calling_thread() {
        let caller = std::thread::current().id();
        let (release, wait) = mpsc::channel();
        let (send, reply) = mpsc::channel();
        let folder = std::env::temp_dir().join("日本語 exports");
        let worker = run_picker(
            move || {
                assert_ne!(caller, std::thread::current().id());
                wait.recv_timeout(Duration::from_secs(5)).ok()
            },
            move |selected| send.send(selected).unwrap(),
        )
        .unwrap();
        release.send(folder.clone()).unwrap();
        assert_eq!(reply.recv_timeout(Duration::from_secs(5)).unwrap(), folder);
        worker.join().unwrap();
    }

    #[test]
    fn cancelling_never_replies_and_permits_another_browse() {
        let mut picker = FolderPicker::default();
        let ticket = picker.begin().unwrap();
        assert!(picker.begin().is_none());
        let (send, reply) = mpsc::channel();
        run_picker(|| None, move |folder| send.send((ticket, folder)).unwrap())
            .unwrap()
            .join()
            .unwrap();
        assert!(matches!(
            reply.recv_timeout(Duration::from_secs(5)),
            Err(mpsc::RecvTimeoutError::Disconnected)
        ));
        assert!(picker.begin().is_some());
    }

    #[test]
    fn a_reopened_sheet_never_accepts_a_late_folder_choice() {
        let mut picker = FolderPicker::default();
        let old = picker.begin().unwrap();
        picker.invalidate();
        assert!(!old.0.load(Ordering::Acquire));
        let new = picker.begin().unwrap();
        assert!(!picker.owns(&old));
        assert!(picker.owns(&new));
        drop(old);
        assert!(picker.begin().is_none());
    }

    #[test]
    fn only_absolute_folder_paths_are_accepted_without_loss() {
        let dir = std::env::temp_dir().join("日本語 exports");
        assert_eq!(folder_path(dir.clone()).as_deref(), dir.to_str());
        assert_eq!(folder_path("relative".into()), None);
        assert_eq!(folder_path(dir.join("bad\0name")), None);
    }
}
