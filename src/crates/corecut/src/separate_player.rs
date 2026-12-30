// SPDX-License-Identifier: AGPL-3.0-or-later
//! A second view of the existing composition. It shares the main player's
//! decoded pixel buffer without a second playback clock or decoder.
use crate::ui::{App, Editor, Theme};
use slint::ComponentHandle;
use slint::winit_030::WinitWindowAccessor;
use slint::winit_030::winit::{dpi, monitor::MonitorHandle, window::Window};
use std::cell::RefCell;

slint::slint! {
    #[edition = "1.19"]
    export component OutputWindow inherits Window {
        in property <string> player-title;
        in property <string> ui-font;
        default-font-family: root.ui-font;
        in property <string> empty-hint;
        in property <color> matte;
        in property <color> ink;
        in property <color> accent;
        title: root.player-title;
        background: root.frame.width > 0 ? #000 : root.matte;
        preferred-width: 960px;
        preferred-height: 540px;
        min-width: 240px;
        min-height: 135px;
        in property <image> frame;
        callback fullscreen(bool);
        callback play();
        callback toggle-fullscreen();
        forward-focus: keys;
        if root.frame.width > 0: Image { source: root.frame; image-fit: contain; }
        if root.frame.width == 0: VerticalLayout {
            alignment: center;
            spacing: 8px;
            Text {
                text: "CoreCut";
                color: root.accent;
                font-weight: 600;
                font-size: 16px;
                horizontal-alignment: center;
            }
            Text {
                text: root.empty-hint;
                color: root.ink;
                accessible-role: text;
                accessible-label: self.text;
                horizontal-alignment: center;
                font-size: 12px;
                wrap: word-wrap;
            }
        }
        keys := FocusScope {
            key-pressed(event) => {
                if event.text == Key.Escape {
                    root.fullscreen(false);
                    return accept;
                }
                if event.text == Key.F11 || event.text == Key.Return {
                    root.toggle-fullscreen();
                    return accept;
                }
                if event.text == " " {
                    root.play();
                    return accept;
                }
                return reject;
            }
        }
        TouchArea { double-clicked => { root.toggle-fullscreen(); } }
    }
}

thread_local! {
    static OUTPUT: RefCell<Option<OutputWindow>> = const { RefCell::new(None) };
    static DISPLAYS: slint::Timer = slint::Timer::default();
}

type Screen = (i32, i32, u32, u32);

fn bounds(screen: &MonitorHandle) -> Screen {
    let p = screen.position();
    let s = screen.size();
    (p.x, p.y, s.width, s.height)
}

// The monitor's coordinates already include its scaling. Never apply the
// editor's scale to the output window, even across a mixed-DPI boundary.
fn placement((left, top, width, height): Screen) -> Option<Screen> {
    // A display can have empty bounds while the OS updates its topology.
    if width < 2 || height < 2 {
        return None;
    }
    let extent = |n| (u64::from(n) * 4 / 5) as u32;
    Some((
        left.saturating_add((width / 10) as i32),
        top.saturating_add((height / 10) as i32),
        extent(width),
        extent(height),
    ))
}

fn fit(window: &Window, screen: &MonitorHandle) {
    if let Some((x, y, width, height)) = placement(bounds(screen)) {
        window.set_outer_position(dpi::PhysicalPosition::new(x, y));
        let _ = window.request_inner_size(dpi::PhysicalSize::new(width, height));
    }
}

// The window returned by show() can still be waiting for its native handle
// or first DPI layout. Only retry the opening placement while it sits at its
// original position. A later drag, maximize or fullscreen takes precedence.
#[derive(Default)]
struct Opening {
    origin: Option<(i32, i32)>,
    attempts: u8,
    sent: bool,
}

#[derive(Debug, PartialEq)]
enum Placement {
    Wait,
    Fit,
    Stop,
}

impl Opening {
    const LIMIT: u8 = 10;

    fn next(
        &mut self,
        position: Option<(i32, i32)>,
        target: Option<bool>,
        interrupted: bool,
    ) -> Placement {
        if interrupted || self.attempts >= Self::LIMIT {
            return Placement::Stop;
        }
        self.attempts += 1;
        let Some(now) = position else {
            return Placement::Wait;
        };
        if *self.origin.get_or_insert(now) != now || (self.sent && target == Some(true)) {
            return Placement::Stop;
        }
        if target.is_none() {
            return Placement::Wait;
        }
        self.sent = true;
        Placement::Fit
    }
}

fn destination(app: &App, allow_current: bool) -> Option<MonitorHandle> {
    app.window()
        .with_winit_window(|window| {
            let current = window
                .current_monitor()
                .or_else(|| window.primary_monitor())?;
            window
                .available_monitors()
                .find(|screen| screen != &current)
                .or_else(|| allow_current.then_some(current))
        })
        .flatten()
}

fn schedule_placement(
    app: slint::Weak<App>,
    player: slint::Weak<OutputWindow>,
    mut opening: Opening,
    input: std::rc::Rc<std::cell::Cell<bool>>,
) {
    slint::Timer::single_shot(std::time::Duration::from_millis(50), move || {
        let (Some(main), Some(output)) = (app.upgrade(), player.upgrade()) else {
            return;
        };
        if input.get() || !main.global::<Editor>().get_secondary_active() {
            return;
        }
        let screen = destination(&main, opening.attempts + 1 >= Opening::LIMIT);
        let action = output
            .window()
            .with_winit_window(|window| {
                let position = window.outer_position().ok().map(|p| (p.x, p.y));
                let target = screen
                    .as_ref()
                    .map(|s| window.current_monitor().as_ref() == Some(s));
                let interrupted = window.is_maximized()
                    || window.is_minimized() == Some(true)
                    || window.fullscreen().is_some();
                let action = opening.next(position, target, interrupted);
                if action == Placement::Fit
                    && let Some(screen) = &screen
                {
                    window.set_decorations(true);
                    fit(window, screen);
                }
                action
            })
            .unwrap_or_else(|| opening.next(None, None, false));
        if action != Placement::Stop && opening.attempts < Opening::LIMIT {
            schedule_placement(app, player, opening, input);
        }
    });
}

// Work in physical pixels, preserving negative origins for monitors to
// the left or above. Leave a reachable part of the title bar on screen.
fn reachable(player: (i32, i32, u32), screen: Screen, scale: f64) -> bool {
    let (x, y, w) = player;
    let (left, top, width, height) = screen;
    let right = i64::from(left) + i64::from(width);
    let end = i64::from(x) + i64::from(w);
    // Only the native frame metrics are logical pixels. An 8-pixel
    // maximized frame at 100% extends 16 pixels past the edge at 200%.
    let metric = |pixels: f64| (pixels * scale).round() as i64;
    i64::from(y) >= i64::from(top) - metric(8.0)
        && i64::from(y) + metric(24.0) <= i64::from(top) + i64::from(height)
        && end.min(right) - i64::from(x.max(left)) >= metric(80.0)
}

fn watch_displays(player: &OutputWindow) {
    let weak = player.as_weak();
    DISPLAYS.with(|timer| {
        timer.start(
            slint::TimerMode::Repeated,
            std::time::Duration::from_secs(2),
            move || {
                let Some(player) = weak.upgrade() else { return };
                player.window().with_winit_window(|w| {
                    if w.is_minimized() == Some(true) {
                        return;
                    }
                    let Ok(origin) = w.outer_position() else {
                        return;
                    };
                    let frame = (origin.x, origin.y, w.outer_size().width);
                    if w.available_monitors()
                        .any(|screen| reachable(frame, bounds(&screen), screen.scale_factor()))
                    {
                        return;
                    }
                    if let Some(screen) = w
                        .primary_monitor()
                        .filter(|s| placement(bounds(s)).is_some())
                        .or_else(|| {
                            w.available_monitors()
                                .find(|s| placement(bounds(s)).is_some())
                        })
                    {
                        player.window().set_fullscreen(false);
                        if w.is_maximized() {
                            w.set_maximized(false);
                        }
                        fit(w, &screen);
                    }
                });
            },
        );
    });
}

pub(crate) fn close(app: &App) {
    DISPLAYS.with(slint::Timer::stop);
    app.global::<Editor>().set_secondary_active(false);
    if let Some(player) = OUTPUT.take() {
        let _ = player.hide();
    }
}

pub(crate) fn present(image: &slint::Image) {
    OUTPUT.with_borrow(|output| {
        if let Some(player) = output {
            player.set_frame(image.clone());
        }
    });
}

fn toggle(app: &App) -> Result<(), slint::PlatformError> {
    let editor = app.global::<Editor>();
    if editor.get_secondary_active() {
        close(app);
        return Ok(());
    }
    let player = OutputWindow::new()?;
    let theme = app.global::<Theme>();
    player.set_player_title(format!("CoreCut — {}", crate::i18n::t("previewPane.player")).into());
    player.set_ui_font(theme.get_font());
    player.set_empty_hint(crate::i18n::t("previewPane.nothingUnderThePlayhead").into());
    player.set_matte(theme.get_well());
    player.set_ink(theme.get_fg_muted());
    player.set_accent(theme.get_accent());
    player.set_frame(editor.get_preview_frame());
    let main = app.as_weak();
    player.on_play(move || {
        if let Some(app) = main.upgrade() {
            app.global::<Editor>().invoke_play_toggled();
        }
    });
    let weak = player.as_weak();
    player.on_toggle_fullscreen(move || {
        if let Some(player) = weak.upgrade() {
            let w = player.window();
            w.set_fullscreen(!w.is_fullscreen());
        }
    });
    let weak = player.as_weak();
    player.on_fullscreen(move |full| {
        if let Some(player) = weak.upgrade() {
            player.window().set_fullscreen(full);
        }
    });
    let main = app.as_weak();
    player.window().on_close_requested(move || {
        DISPLAYS.with(slint::Timer::stop);
        if let Some(app) = main.upgrade() {
            app.global::<Editor>().set_secondary_active(false);
        }
        OUTPUT.take();
        slint::CloseRequestResponse::HideWindow
    });
    player.show()?;
    // Physical coordinates work with mixed DPI and monitors left of the primary.
    if cfg!(windows) {
        use slint::winit_030::{EventResult, winit::event::WindowEvent};
        let input = std::rc::Rc::new(std::cell::Cell::new(false));
        let flag = input.clone();
        player.window().on_winit_window_event(move |_, event| {
            if matches!(
                event,
                WindowEvent::MouseInput { .. }
                    | WindowEvent::Touch(_)
                    | WindowEvent::KeyboardInput { .. }
            ) {
                flag.set(true);
            }
            EventResult::Propagate
        });
        let origin = player
            .window()
            .with_winit_window(|w| w.outer_position().ok().map(|p| (p.x, p.y)))
            .flatten();
        schedule_placement(
            app.as_weak(),
            player.as_weak(),
            Opening {
                origin,
                ..Default::default()
            },
            input,
        );
    } else {
        let destination = destination(app, true);
        player.window().with_winit_window(|window| {
            window.set_decorations(true);
            if let Some(screen) = destination {
                fit(window, &screen);
            }
        });
    }
    watch_displays(&player);
    OUTPUT.set(Some(player));
    editor.set_secondary_active(true);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{Opening, Placement, placement, reachable};

    #[test]
    fn removal_of_the_scaled_left_display_recovers_to_the_primary_once() {
        let primary = (0, 0, 2560, 1440);
        let secondary = (-1920, 362, 1920, 1080);
        let player = (-1728, 470, 1536);
        assert_eq!(placement(secondary), Some((-1728, 470, 1536, 864)));
        assert!(reachable(player, secondary, 1.5));
        assert!(!reachable(player, primary, 1.25));
        assert_eq!(placement((0, 0, 0, 0)), None);
        let (x, y, w, h) = placement(primary).unwrap();
        assert_eq!((x, y, w, h), (256, 144, 2048, 1152));
        assert!(reachable((x, y, w), primary, 1.25));
    }

    #[test]
    fn mixed_dpi_title_bar_allows_scaled_frame_but_requires_a_usable_grip() {
        let above = (0, -2160, 3840, 2160);
        assert!(reachable((-16, -2176, 3872), above, 2.0));
        assert!(!reachable((3750, -2100, 1024), above, 2.0));
        assert!(reachable((3750, -2100, 1024), above, 1.0));
        assert!(reachable((3680, -2100, 1024), above, 2.0));
    }

    #[test]
    fn delayed_window_gets_another_attempt_then_stays_put() {
        let mut state = Opening::default();
        assert_eq!(state.next(None, None, false), Placement::Wait);
        assert_eq!(state.next(Some((96, 96)), None, false), Placement::Wait);
        for _ in 0..2 {
            assert_eq!(
                state.next(Some((96, 96)), Some(false), false),
                Placement::Fit
            );
        }
        assert_eq!(
            state.next(Some((-1728, 470)), Some(true), false),
            Placement::Stop
        );
    }

    #[test]
    fn never_override_a_drag_or_keep_retrying_without_a_window() {
        let mut state = Opening::default();
        assert_eq!(state.next(Some((96, 96)), None, false), Placement::Wait);
        assert_eq!(
            state.next(Some((128, 110)), Some(false), false),
            Placement::Stop
        );
        assert_eq!(
            Opening::default().next(Some((96, 96)), Some(false), true),
            Placement::Stop
        );
        let mut pending = Opening::default();
        for _ in 0..Opening::LIMIT {
            assert_eq!(pending.next(None, None, false), Placement::Wait);
        }
        assert_eq!(
            pending.next(Some((96, 96)), Some(false), false),
            Placement::Stop
        );
    }

    #[test]
    fn recover_only_when_the_player_is_out_of_reach() {
        let primary = (0, 0, 1920, 1080);
        let left = (-2560, -250, 2560, 1440);
        let on_left = (-2320, -100, 2048);
        assert!(reachable(on_left, left, 1.0));
        assert!(!reachable(on_left, primary, 1.0));
        assert!(reachable((-8, -8, 1936), primary, 1.0));
        assert!(reachable((-300, 72, 960), primary, 1.0));
        assert!(!reachable((1900, 120, 960), primary, 1.0));
        assert!(!reachable((120, -540, 960), primary, 1.0));
    }
}

pub(crate) fn install(app: &App) {
    let main = app.as_weak();
    app.global::<Editor>().on_toggle_secondary(move || {
        if let Some(app) = main.upgrade()
            && let Err(error) = toggle(&app)
        {
            crate::host::Shell::with(|shell, _| {
                let mut studio = shell.studio.borrow_mut();
                studio.notify(&error.to_string(), true);
                studio.publish_status(&app);
            });
        }
    });
}
