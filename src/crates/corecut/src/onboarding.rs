// SPDX-License-Identifier: AGPL-3.0-or-later

//! First-launch policy and Home progress. The worker owns all draft I/O;
//! only the short, allowlisted preferences pass precedes window creation.

use crate::{
    host::{self, Shell},
    i18n::{self, t, tf},
    keymap, platform, prefs,
    studio::RATES,
    ui::App,
};
use corecut_host::{
    AppDirs,
    capcut::onboarding::{Pass, Settings},
    projects,
};
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};
use std::time::{Duration, Instant};

fn translated(
    settings: &Settings,
    mut editor: prefs::EditorDefaults,
) -> (serde_json::Value, Vec<&'static str>) {
    let mut names = Vec::new();
    if let Some(enabled) = settings.encode {
        editor.disable_hardware_encode = !enabled;
        names.push("hardware encoding");
    }
    if let Some(enabled) = settings.decode {
        editor.disable_hardware_decode = !enabled;
        names.push("hardware decoding");
    }
    if let Some(ms) = settings.still_ms {
        editor.image_duration_ms = ms;
        names.push("still image duration");
    }
    if let Some((n, d)) = settings.rate
        && let Some(index) = RATES
            .iter()
            .position(|(_, num, den)| *num * i64::from(d) == *den * i64::from(n))
    {
        editor.rate = index as u32;
        names.push("project frame rate");
    }
    if let Some(drop) = settings.drop_frame {
        editor.time_display = if drop { 2 } else { 0 };
        names.push("timecode display");
    }
    editor.normalize();
    let mut result = serde_json::json!({"editor":editor});
    if let Some(language) = &settings.language
        && let Some((code, _)) = i18n::BUILT_IN
            .iter()
            .find(|(code, _)| code.eq_ignore_ascii_case(language))
    {
        result["locale"] = serde_json::Value::String((*code).to_owned());
        names.push("language");
    }
    if let Some(profile) = &settings.shortcuts {
        let mut fresh = prefs::Preferences::default();
        let plan = keymap::capcut::Plan::preview(&fresh, profile);
        if !plan.changes.is_empty() {
            plan.apply(&mut fresh);
            result["keybinds"] = serde_json::json!(fresh.keybinds);
            result["importedKeybinds"] = serde_json::json!(fresh.imported_keybinds);
            names.push("keyboard shortcuts");
        }
    }
    (result, names)
}

#[cfg(windows)]
fn installed(dirs: &AppDirs) -> bool {
    use std::os::windows::ffi::OsStringExt;
    let Some(folder) = dirs.config.parent() else {
        return false;
    };
    if !dirs.config.ends_with("portable") || dirs.config != dirs.data {
        return false;
    }
    // Setup writes its final destination, never embedded in a ZIP. A
    // relocated backup or a drive shared with another user must not enrol.
    let marker = folder.join(".corecut-installed");
    let Ok(meta) = marker.symlink_metadata() else {
        return false;
    };
    if !meta.is_file() || meta.len() > 65534 || meta.len() % 2 != 0 {
        return false;
    }
    let Ok(bytes) = std::fs::read(marker) else {
        return false;
    };
    let wide = bytes
        .chunks_exact(2)
        .map(|p| u16::from_le_bytes([p[0], p[1]]))
        .collect::<Vec<_>>();
    let expected = std::path::PathBuf::from(std::ffi::OsString::from_wide(
        wide.strip_prefix(&[0xfeff]).unwrap_or(&wide),
    ));
    expected.is_absolute()
        && expected == folder
        && std::env::current_exe().is_ok_and(|p| p.parent() == Some(folder))
}

#[cfg(not(windows))]
fn installed(_: &AppDirs) -> bool {
    false
}

pub(crate) fn first_run(dirs: &AppDirs) -> Option<Pass> {
    // A portable installation may be a temporary preview or a shared drive.
    // Never link the host user's private library into a portable build.
    if !dirs.config.ends_with(corecut_host::dirs::IDENTIFIER) && !installed(dirs) {
        return None;
    }
    let mut pass = Pass::first_run(dirs)?;
    let (seed, names) = translated(&pass.settings, prefs::Preferences::load(dirs).editor);
    if !names.is_empty()
        && let Ok(bytes) = serde_json::to_vec_pretty(&seed)
        && pass.seed(&bytes, names).is_err()
    {
        log::warn!("First-run import could not initialize editor preferences.");
    }
    Some(pass)
}

fn clear(app: &App) {
    app.set_migration_active(false);
    app.set_migration_status("".into());
    app.set_migration_action("".into());
}

fn error(app: &App) {
    app.set_migration_active(false);
    app.set_migration_status(t("start.migrationError").into());
    app.set_migration_action(t("voiceover.close").into());
    app.on_migration_clicked(|| Shell::with(|_, app| clear(&app)));
}

pub(crate) fn start(pass: Pass) {
    host::spawn_long(
        move || pass.scan(),
        |_, app, _, result| {
            let Ok(pass) = result else {
                error(app);
                return;
            };
            let total = pass.count();
            let stop = Arc::new(AtomicBool::new(false));
            if total != 0 {
                app.set_migration_active(true);
                app.set_migration_status(tf("start.migrationReady", &[&total]).into());
                app.set_migration_action(t("start.migrationSkip").into());
                let cancel = stop.clone();
                app.on_migration_clicked(move || {
                    cancel.store(true, Ordering::Release);
                    Shell::with(|_, app| {
                        app.set_migration_status(t("start.migrationStopping").into());
                        app.set_migration_action("".into());
                    });
                });
            }
            // The countdown starts after discovery so the user always has a
            // chance to skip, even on a slow disk or a busy first launch.
            let wait = if total > 0 {
                Duration::from_secs(6)
            } else {
                Duration::ZERO
            };
            slint::Timer::single_shot(wait, move || run(pass, stop));
        },
    );
}

fn run(pass: Pass, stop: Arc<AtomicBool>) {
    host::spawn_long(
        move || {
            let mut last = Instant::now();
            pass.run(&stop, |index, total| {
                if index > 1 && index < total && last.elapsed() < Duration::from_millis(200) {
                    return;
                }
                last = Instant::now();
                let cancelled = stop.clone();
                let _ = slint::invoke_from_event_loop(move || {
                    if !cancelled.load(Ordering::Acquire) {
                        Shell::with(|_, app| {
                            app.set_migration_status(
                                tf("start.migrationProgress", &[&index, &total]).into(),
                            );
                            app.set_migration_action(t("start.migrationStop").into());
                        });
                    }
                });
            })
        },
        |studio, app, _, result| {
            studio.recents = projects::recents(&studio.host.dirs.config);
            studio.refresh_art();
            let Ok(summary) = result else {
                error(app);
                return;
            };
            app.set_migration_active(false);
            if summary.imported == 0 && summary.review == 0 && !summary.stopped {
                clear(app);
                return;
            }
            let text = if summary.stopped {
                t("start.migrationStopped")
            } else {
                tf("start.migrationDone", &[&summary.imported, &summary.review])
            };
            app.set_migration_status(text.into());
            app.set_migration_action(t("start.migrationReport").into());
            app.on_migration_clicked(move || {
                Shell::with(|_, app| {
                    if platform::reveal(&summary.report.to_string_lossy()).is_err() {
                        error(&app);
                    } else {
                        clear(&app);
                    }
                });
            });
        },
    );
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn first_run_only_seeds_approved_chords_not_raw_profile_data() {
        let settings = Settings {
            shortcuts: Some(corecut_host::capcut::shortcuts::Profile {
                name: "Custom1",
                sequence: [
                    ("cutoff".to_owned(), vec!["Alt+T".to_owned()]),
                    ("customText".to_owned(), vec!["private-value".to_owned()]),
                    ("paste".to_owned(), vec!["Ctrl+O".to_owned()]),
                ]
                .into_iter()
                .collect(),
            }),
            ..Default::default()
        };
        let (seed, names) = translated(&settings, Default::default());
        assert_eq!(names, ["keyboard shortcuts"]);
        assert_eq!(seed["keybinds"], serde_json::json!({"split":"alt+t"}));
        assert_eq!(seed["importedKeybinds"], seed["keybinds"]);
        assert!(!seed.to_string().contains("private-value"));
    }

    #[test]
    fn preferences_are_translated_by_meaning_and_retain_machine_defaults() {
        let settings = Settings {
            encode: Some(false),
            decode: Some(true),
            still_ms: Some(4250),
            rate: Some((60_000, 1001)),
            drop_frame: Some(true),
            language: Some("not-a-locale".into()),
            shortcuts: None,
        };
        let defaults = prefs::EditorDefaults {
            proxy_height: 540,
            update_check: true,
            ..Default::default()
        };
        let (result, names) = translated(&settings, defaults);
        let editor: prefs::EditorDefaults =
            serde_json::from_value(result["editor"].clone()).unwrap();
        assert_eq!(editor.image_duration_ms, 4250);
        assert_eq!(editor.proxy_height, 540);
        assert!(
            editor.update_check
                && editor.disable_hardware_encode
                && !editor.disable_hardware_decode
        );
        assert_eq!(editor.time_display, 2);
        assert_eq!(editor.rate, 9);
        assert_eq!(names.len(), 5);
        assert_eq!(result.as_object().unwrap().len(), 1);
    }
}
