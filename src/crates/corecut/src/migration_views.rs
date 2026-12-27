// SPDX-License-Identifier: AGPL-3.0-or-later
//! Render the real desktop controls with synthetic model data. No OS windows,
//! recent files, user preferences, network or media assets are involved.
use crate::{dock, i18n, ui::*};
use slint::platform::software_renderer::{MinimalSoftwareWindow, RepaintBufferType};
use slint::platform::{Platform, WindowAdapter};
use slint::{ModelRc, VecModel};
use std::rc::Rc;

struct Headless(Rc<MinimalSoftwareWindow>);
impl Platform for Headless {
    fn create_window_adapter(&self) -> Result<Rc<dyn WindowAdapter>, slint::PlatformError> {
        Ok(self.0.clone())
    }
}

#[test]
#[ignore = "Opt-in documentation captures. Set CORECUT_CAPTURE_DIR to an empty folder."]
fn render_migration_views() {
    let dest = std::path::PathBuf::from(
        std::env::var_os("CORECUT_CAPTURE_DIR").expect("capture directory"),
    );
    assert!(dest.is_dir() && dest.read_dir().unwrap().next().is_none());
    let window = MinimalSoftwareWindow::new(RepaintBufferType::NewBuffer);
    slint::platform::set_platform(Box::new(Headless(window.clone()))).unwrap();
    let app = App::new().unwrap();
    let words = app.global::<I18n>();
    words.on_lookup(|_, k| i18n::t(&k).into());
    words.on_lookup1(|_, k, a| i18n::tf(&k, &[&a]).into());
    words.on_lookup2(|_, k, a, b| i18n::tf(&k, &[&a, &b]).into());
    words.on_lookup_upper(|_, k| i18n::t(&k).to_uppercase().into());
    words.set_lang("en".into());
    app.global::<Fmt>().on_format_frames(|frames, rate, mode| {
        crate::format::display_frames(frames, rate, mode).into()
    });
    app.global::<Theme>().set_dark(true);
    app.set_app_version(env!("CARGO_PKG_VERSION").into());
    app.set_on_start(true);
    app.set_recents_total(1);
    app.set_recents(ModelRc::new(VecModel::from(vec![RecentProjectData {
        path: "D:/Films/Harbor".into(),
        name: "Harbor".into(),
        size: "8 MB".into(),
        when: "Today".into(),
        length: "0:04".into(),
        ..Default::default()
    }])));
    app.show().unwrap();
    let capture = |name: &str, w: u32, h: u32| {
        window.set_size(slint::PhysicalSize::new(w, h));
        slint::platform::update_timers_and_animations();
        let shot = app.window().take_snapshot().unwrap();
        assert_eq!((shot.width(), shot.height()), (w, h));
        image::save_buffer(
            dest.join(format!("{}.png", name)),
            shot.as_bytes(),
            w,
            h,
            image::ColorType::Rgba8,
        )
        .unwrap();
    };
    #[cfg(windows)]
    crate::splash::artwork()
        .unwrap()
        .save(dest.join("splash.png"))
        .unwrap();
    let labels = |values: &[&str]| -> ModelRc<slint::SharedString> {
        ModelRc::new(VecModel::from(
            values
                .iter()
                .map(|v| slint::SharedString::from(*v))
                .collect::<Vec<_>>(),
        ))
    };
    capture("home", 1440, 900);
    // Simulate an offer without contacting GitHub or starting the installer.
    app.set_update_version("0.2.18".into());
    capture("update", 1120, 720);
    app.set_update_version("".into());
    let mut settings = SettingsData {
        open: true,
        tab: 8,
        pref_project_path: "D:/Films".into(),
        pref_export_path: "D:/Renders".into(),
        pref_preview_bytes: "0 B".into(),
        pref_project_aspects: labels(&["16:9", "9:16"]),
        pref_project_sizes: labels(&["1920 × 1080", "1280 × 720"]),
        pref_project_rates: labels(&["30 fps", "24 fps"]),
        pref_speakers: labels(&["System default"]),
        pref_decode: true,
        pref_encode: true,
        pref_snap: true,
        pref_updates: true,
        pref_hover: true,
        pref_scrub_audio: true,
        pref_trim: true,
        pref_meters: true,
        pref_cache_age: 1,
        pref_save_delay: 1,
        pref_quality: 1,
        ..Default::default()
    };
    for (tab, view) in [
        (8, "settings"),
        (9, "edit"),
        (10, "performance"),
        (0, "general"),
        (7, "shortcuts"),
    ] {
        settings.tab = tab;
        app.set_settings(settings.clone());
        capture(view, 1120, 760);
    }
    app.global::<Theme>().set_dark(false);
    settings.tab = 8;
    settings.pref_project_path =
        "D:/Films/2026/December/Harbor/Camera A/Selects/Takes/Assembly".into();
    app.set_settings(settings);
    capture("settings-light", 940, 625);
    app.set_settings(Default::default());
    app.global::<Theme>().set_dark(true);
    capture("home-compact", 940, 650);
    // Follow the real navigation control so the documentation exercises
    // the same grid-to-list transition as a click on the Library tab.
    let click = |x, y| {
        use slint::platform::{PointerEventButton, WindowEvent};
        let position = slint::LogicalPosition::new(x, y);
        let button = PointerEventButton::Left;
        for event in [
            WindowEvent::PointerMoved { position },
            WindowEvent::PointerPressed { position, button },
            WindowEvent::PointerReleased { position, button },
        ] {
            app.window().dispatch_event(event);
        }
        slint::platform::update_timers_and_animations();
    };
    click(76., 134.);
    capture("library", 1440, 900);
    app.set_show_removed(true);
    capture("removed", 940, 650);
    app.set_show_removed(false);
    app.set_on_start(false);
    app.set_project_name("Harbor".into());
    let editor = app.global::<Editor>();
    editor.set_timeline_tabs(ModelRc::new(VecModel::from(vec![TimelineTabData {
        id: "1".into(),
        name: "Timeline 1".into(),
    }])));
    editor.set_tracks(ModelRc::new(VecModel::from(vec![TrackData {
        id: "1".into(),
        height: 82.,
        visible: true,
        shows_eye: true,
        ..Default::default()
    }])));
    editor.set_count_tracks(1);
    editor.set_project_name("Harbor".into());
    editor.set_project_folder("D:/Films/Harbor".into());
    editor.set_project_aspect("16:9".into());
    editor.set_timeline_name("Timeline 1".into());
    editor.set_project_output("1920 × 1080".into());
    editor.set_project_rate("30.00 fps".into());
    editor.set_project_duration("00:00:00:00".into());
    editor.set_seconds_per_pixel(0.05);
    editor.set_output_width(1920);
    editor.set_output_height(1080);
    editor.set_frame_rate(30.);
    editor.set_quality_index(1);
    let mut layout = dock::DockLayout::default();
    dock::lay_out(&dock::default_dock(), (8., 0., 1424., 830.), &mut layout);
    editor.set_seats(ModelRc::new(VecModel::from(layout.seats)));
    editor.set_dividers(ModelRc::new(VecModel::from(layout.dividers)));
    capture("editor", 1440, 900);
    let mut compact = dock::DockLayout::default();
    dock::lay_out(&dock::default_dock(), (8., 0., 1008., 650.), &mut compact);
    editor.set_seats(ModelRc::new(VecModel::from(compact.seats)));
    editor.set_dividers(ModelRc::new(VecModel::from(compact.dividers)));
    capture("editor-compact", 1024, 720);
    click(616., 55.);
    capture("quality", 1024, 720);
    click(790., 328.);
    let mut job = ExportData {
        open: true,
        name: "Harbor".into(),
        path: "D:/Renders/Harbor.mp4".into(),
        duration: "00:00:04:00".into(),
        format: "1920 × 1080 · 30 fps".into(),
        encoding: "H.264".into(),
        target: 10.,
        size_chosen: "5 MB".into(),
        resolutions: labels(&["1920 × 1080"]),
        resolution_details: labels(&["Timeline"]),
        rates: labels(&["30 fps"]),
        rate_details: labels(&["Timeline"]),
        h264_encodable: true,
        rate_controlled: true,
        stage: "Rendering video".into(),
        progress: 0.42,
        eta: "00:00:03".into(),
        done_size: "5 MB".into(),
        done_mbps: "10 Mbps".into(),
        message: "Choose a writable folder and try again.".into(),
        ..Default::default()
    };
    for (phase, view) in [
        (ExportPhase::Idle, "export"),
        (ExportPhase::Running, "progress"),
        (ExportPhase::Done, "finished"),
        (ExportPhase::Failed, "retry"),
    ] {
        job.phase = phase;
        app.set_export(job.clone());
        capture(view, 1024, 720);
    }
    app.set_export(Default::default());
    app.global::<Theme>().set_dark(false);
    capture("editor-light", 1024, 720);
    app.hide().unwrap();
}
