// SPDX-License-Identifier: AGPL-3.0-or-later
//! The share sheet owns one session, independent of its visibility. Only
//! snapshots of worker state cross the event-loop boundary.

use std::cell::{Cell, RefCell};
use std::net::Ipv4Addr;
use std::path::PathBuf;
use std::rc::Rc;
use std::time::{Duration, Instant};

use corecut_sync::{Session, Status};
use slint::{ComponentHandle, Timer, TimerMode};

use crate::host::{self, Shell};
use crate::i18n::{t, tf};
use crate::ui::{App, Sharing};

// Home can list projects with identical names in different folders.
// Carry the exact selection through the review and explicit Send steps.
#[derive(Clone)]
struct Offer {
    path: String,
    name: String,
}

impl Offer {
    fn from_library(recents: &[corecut_host::projects::Recent], path: &str) -> Option<Self> {
        let selected = recents.iter().find(|r| r.present && r.info.path == path)?;
        Some(Self {
            path: selected.info.path.clone(),
            name: selected.info.name.clone(),
        })
    }

    fn verify(&self) -> Result<(), String> {
        let current = corecut_host::projects::open(&self.path)?;
        if current.name != self.name {
            return Err("The selected project changed. Choose it again before sharing.".to_owned());
        }
        Ok(())
    }
}

#[derive(Default)]
pub(super) struct Panel {
    job: RefCell<Option<Session>>,
    // Explicitly selected on Home. Never fall back to the active edit.
    offered: RefCell<Option<Offer>>,
    sending: Cell<Option<u64>>,
    latest: RefCell<Option<PathBuf>>,
    addresses: RefCell<Vec<Ipv4Addr>>,
    copied: Cell<Option<Instant>>,
    // On X11 the clipboard owner must stay alive after a successful copy.
    clipboard: RefCell<Option<arboard::Clipboard>>,
    timer: Timer,
}

fn alert(sheet: &Sharing<'_>, error: impl ToString) {
    sheet.set_failed(true);
    sheet.set_status(error.to_string().into());
}

impl Panel {
    fn prepare(&self, sheet: &Sharing<'_>, name: &str, receiving: bool, selected: Option<Offer>) {
        self.offered.replace(selected);
        sheet.set_project(name.into());
        sheet.invoke_choose(receiving);
        sheet.set_status("".into());
        sheet.set_failed(false);
        sheet.set_progress(-1.);
        sheet.set_invite("".into());
        let choices = corecut_sync::addresses();
        sheet.set_multiple(choices.len() > 1);
        sheet.set_address(
            choices
                .first()
                .map(ToString::to_string)
                .unwrap_or_default()
                .into(),
        );
        self.addresses.replace(choices);
    }

    pub(super) fn shutdown(&self) {
        self.timer.stop();
        self.job.borrow_mut().take();
        self.sending.set(None);
        self.copied.set(None);
    }

    fn start(self: &Rc<Self>, app: &App, job: Result<Session, impl ToString>, sending: bool) {
        let sheet = app.global::<Sharing>();
        let job = match job {
            Ok(job) => job,
            Err(error) => return alert(&sheet, error),
        };
        self.sending.set(sending.then(host::project_epoch));
        self.copied.set(None);
        self.job.replace(Some(job));
        sheet.set_invite("".into());
        sheet.set_failed(false);
        sheet.set_active(true);
        sheet.set_ready(false);
        if !sending {
            self.latest.borrow_mut().take();
            sheet.set_has_latest(false);
        }
        let weak = Rc::downgrade(self);
        self.timer
            .start(TimerMode::Repeated, Duration::from_millis(250), move || {
                if let Some(panel) = weak.upgrade() {
                    Shell::with(|_, app| panel.refresh(&app));
                }
            });
        self.refresh(app);
    }

    fn refresh(&self, app: &App) {
        let sheet = app.global::<Sharing>();
        if self
            .sending
            .get()
            .is_some_and(|epoch| epoch != host::project_epoch())
        {
            self.stop(&sheet);
            return;
        }
        let Some(status) = self.job.borrow().as_ref().map(Session::status) else {
            return;
        };
        if let Some(path) = &status.latest {
            self.latest.replace(Some(path.clone()));
            sheet.set_has_latest(true);
        }
        sheet.set_active(status.active);
        sheet.set_ready(status.ready);
        sheet.set_progress(status.progress.unwrap_or(-1.0));
        if let Some(message) = &status.error {
            alert(&sheet, message);
        } else {
            sheet.set_failed(false);
            sheet.set_status(self.describe(&status).into());
        }
        if !status.active {
            self.shutdown();
        }
    }

    fn describe(&self, state: &Status) -> String {
        if self.sending.get().is_some() {
            if self
                .copied
                .get()
                .is_some_and(|at| at.elapsed() < Duration::from_secs(3))
            {
                return t("sharing.copied");
            }
            if !state.ready || state.progress.is_some() {
                return t("sharing.preparing");
            }
            let size = format!("{:.1}", state.bytes as f64 / 1048576.);
            return tf(
                "sharing.available",
                &[
                    &state.files,
                    &size,
                    &state.completed,
                    &state.remaining.div_ceil(60),
                ],
            );
        }
        if state.progress.is_some() {
            return t("sharing.downloading");
        }
        if state.latest.is_none() {
            return t("sharing.connecting");
        }
        if state.active {
            tf("sharing.following", &[&state.completed])
        } else {
            t("sharing.received")
        }
    }

    fn stop(&self, sheet: &Sharing<'_>) {
        self.shutdown();
        sheet.set_active(false);
        sheet.set_ready(false);
        sheet.set_failed(false);
        sheet.set_progress(-1.);
        sheet.set_status(t("sharing.stopped").into());
    }

    fn copy(&self, sheet: &Sharing<'_>) {
        let Some(invite) = self.job.borrow().as_ref().and_then(Session::invite) else {
            return;
        };
        let result = (|| -> Result<(), arboard::Error> {
            let mut clipboard = self.clipboard.borrow_mut();
            if clipboard.is_none() {
                *clipboard = Some(arboard::Clipboard::new()?);
            }
            let options = clipboard.as_mut().unwrap().set();
            #[cfg(windows)]
            let options = {
                use arboard::SetExtWindows;
                options
                    .exclude_from_monitoring()
                    .exclude_from_cloud()
                    .exclude_from_history()
            };
            options.text(invite)
        })();
        if result.is_ok() {
            self.copied.set(Some(Instant::now()));
            sheet.set_status(t("sharing.copied").into());
        } else {
            alert(sheet, t("sharing.clipboardError"));
        }
    }
}

pub(super) fn install(app: &App) -> Rc<Panel> {
    let panel = Rc::new(Panel::default());
    let sheet = app.global::<Sharing>();
    if let Some(path) = dirs::video_dir().filter(|p| p.is_dir()) {
        sheet.set_destination(path.to_string_lossy().as_ref().into());
    }
    let view = panel.clone();
    sheet.on_show_panel(move || {
        Shell::with(|shell, app| {
            let sheet = app.global::<Sharing>();
            if !sheet.get_active() {
                let studio = shell.studio.borrow();
                let name = studio
                    .session
                    .as_ref()
                    .map(|s| s.name())
                    .unwrap_or_default();
                view.prepare(
                    &sheet,
                    name,
                    name.is_empty() || view.latest.borrow().is_some(),
                    None,
                );
            }
            sheet.set_visible(true);
        })
    });
    let offer = panel.clone();
    sheet.on_offer_project(move |path| {
        Shell::with(|shell, app| {
            let sheet = app.global::<Sharing>();
            if sheet.get_active() {
                return;
            }
            let studio = shell.studio.borrow();
            if !studio.on_start || studio.start.busy || studio.start.removed.is_some() {
                return;
            }
            let Some(selected) = Offer::from_library(&studio.recents, path.as_str()) else {
                return;
            };
            let name = selected.name.clone();
            offer.prepare(&sheet, &name, false, Some(selected));
            sheet.set_visible(true);
        });
    });
    // Only open the companion. No invite, account, file or path in the URL.
    sheet.on_mobile_devices(|| {
        Shell::with(|_, app| {
            let sheet = app.global::<Sharing>();
            if !sheet.get_active()
                && let Err(error) =
                    crate::platform::open_link("https://gilboyjohn.github.io/CoreCut/#devices")
            {
                alert(&sheet, error);
            }
        })
    });
    let cycle = panel.clone();
    sheet.on_cycle_address(move || {
        Shell::with(|_, app| {
            let sheet = app.global::<Sharing>();
            let mut choices = cycle.addresses.borrow_mut();
            if !sheet.get_active() && choices.len() > 1 {
                choices.rotate_left(1);
                sheet.set_address(choices[0].to_string().into());
            }
        })
    });
    let send = panel.clone();
    sheet.on_start_share(move || {
        Shell::with(|shell, app| {
            let sheet = app.global::<Sharing>();
            if sheet.get_active() || sheet.get_receiving() {
                return;
            }
            let Some(&ip) = send.addresses.borrow().first() else {
                return;
            };
            let mut studio = shell.studio.borrow_mut();
            if let Some(selected) = send.offered.borrow().clone() {
                if !studio.on_start
                    || !studio.recents.iter().any(|r| {
                        r.present && r.info.path == selected.path && r.info.name == selected.name
                    })
                {
                    return alert(&sheet, t("start.folderNotFound"));
                }
                // Start sharing is the first network action. Recheck the
                // selection on the worker before the sync packer reads media.
                let folder = PathBuf::from(&selected.path);
                send.start(
                    &app,
                    Session::share(folder, ip, move || selected.verify()),
                    true,
                );
                return;
            }
            let Some(session) = studio.session.as_mut() else {
                return;
            };
            let save = session.prepare_save(None);
            let folder = save.folder.clone();
            send.start(
                &app,
                Session::share(folder, ip, move || corecut_host::session::write_save(&save)),
                true,
            );
        })
    });
    let copy = panel.clone();
    sheet.on_copy_invite(move || Shell::with(|_, app| copy.copy(&app.global::<Sharing>())));
    sheet.on_browse(|| {
        Shell::with(|_, app| {
            let sheet = app.global::<Sharing>();
            if sheet.get_active() {
                return;
            }
            let current = sheet.get_destination().to_string();
            let title = t("sharing.destination");
            host::after_dialog(
                move || crate::platform::pick_folder(&title, &current),
                |_, app, _, path| {
                    app.global::<Sharing>()
                        .set_destination(path.to_string_lossy().as_ref().into());
                },
            );
        })
    });
    let get = panel.clone();
    sheet.on_receive(move || {
        Shell::with(|_, app| {
            let sheet = app.global::<Sharing>();
            if sheet.get_active() || !sheet.get_receiving() {
                return;
            }
            let folder = PathBuf::from(sheet.get_destination().as_str());
            get.start(
                &app,
                Session::receive(sheet.get_invite().as_str(), folder, sheet.get_follow()),
                false,
            );
        })
    });
    let stop = panel.clone();
    sheet.on_stop(move || Shell::with(|_, app| stop.stop(&app.global::<Sharing>())));
    let open = panel.clone();
    sheet.on_open_latest(move || {
        Shell::with(|shell, app| {
            let sheet = app.global::<Sharing>();
            let latest = open.latest.borrow();
            let Some(path) = latest.as_ref().and_then(|p| p.to_str()) else {
                return;
            };
            let mut studio = shell.studio.borrow_mut();
            // Open performs the same ordered save and lock checks as File > Open.
            match studio.open_project_at(path) {
                Ok(()) => {
                    sheet.set_visible(false);
                    sheet.set_invite("".into());
                    studio.refresh_art();
                    studio.publish(&app, &shell.models);
                }
                Err(error) => alert(&sheet, error),
            }
        })
    });
    panel
}

#[cfg(test)]
mod offer_tests {
    use super::Offer;
    use corecut_host::projects::{ProjectInfo, Recent};

    #[test]
    fn offer_keeps_the_selected_folder_even_if_names_match() {
        let row = |path: &str, present| Recent {
            info: ProjectInfo {
                name: "Harbor".into(),
                path: path.into(),
                width: 1920,
                height: 1080,
                rate_num: 25,
                rate_den: 1,
                canvas: [0, 0, 0, 255],
                opened_at: 1,
            },
            present,
            edited_at: None,
        };
        let rows = [
            row("set-one", true),
            row("set-two", true),
            row("offline", false),
        ];
        let selected = Offer::from_library(&rows, "set-two").unwrap();
        assert_eq!(selected.path, "set-two");
        assert_eq!(selected.name, "Harbor");
        assert!(Offer::from_library(&rows, "offline").is_none());
        assert!(Offer::from_library(&rows, "absent").is_none());
    }
}
