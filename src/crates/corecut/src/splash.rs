// SPDX-License-Identifier: AGPL-3.0-or-later

//! A startup surface independent of the renderer being initialized. The
//! Windows thread owns its own bitmap, window and message queue. Dropping
//! the guard closes it on either the first event loop turn or a startup error.

use std::sync::mpsc;
use std::time::Duration;
use windows_sys::Win32::{
    Graphics::Gdi::{CreateBitmap, DeleteObject},
    System::SystemServices::SS_BITMAP,
    UI::WindowsAndMessaging::*,
};

pub(crate) struct Splash {
    _lifetime: mpsc::Sender<()>,
}

impl Splash {
    pub(crate) fn show() -> Option<Self> {
        let (sender, receiver) = mpsc::channel();
        std::thread::Builder::new()
            .name("corecut-startup".into())
            .spawn(move || display(receiver))
            .ok()?;
        Some(Self { _lifetime: sender })
    }
}

/// Keep the launch mark independent of the GPU and the saved project. The
/// subtle border identifies the extent of the undecorated startup window.
pub(crate) fn artwork() -> Option<image::RgbaImage> {
    let mut pixels = image::load_from_memory(include_bytes!("../ui/assets/startup.png"))
        .ok()?
        .into_rgba8();
    let background = *pixels.get_pixel(0, 0);
    let (w, h) = pixels.dimensions();
    for (x, y, p) in pixels.enumerate_pixels_mut() {
        if y + 3 >= h {
            let fade = (x * 70 / w) as u8;
            *p = image::Rgba([106 - fade, 236 - fade / 4, 242 - fade / 5, 255]);
        } else if x == 0 || x + 1 == w || y == 0 {
            *p = image::Rgba([55, 66, 69, 255]);
        } else if *p == background {
            let shade = (y * 10 / h) as u8;
            *p = image::Rgba([16 - shade / 2, 36 - shade * 2, 40 - shade * 2, 255]);
        }
    }
    Some(pixels)
}

fn display(lifetime: mpsc::Receiver<()>) {
    let Some(mut pixels) = artwork() else {
        return;
    };
    let (width, height) = (pixels.width() as i32, pixels.height() as i32);
    // GDI expects BGRX. A zero unused byte also prevents the static
    // control from manufacturing an alpha-blended copy of the bitmap.
    for pixel in pixels.pixels_mut() {
        pixel.0.swap(0, 2);
        pixel.0[3] = 0;
    }
    if lifetime.try_recv() == Err(mpsc::TryRecvError::Disconnected) {
        return;
    }
    // SAFETY: the class and title are static wide strings. CreateBitmap
    // copies the complete 32-bit-per-pixel buffer from the bundled PNG.
    // Both handles stay on this thread, with the bitmap alive until after
    // the static control is destroyed. No pointers outlive their referents.
    unsafe {
        let bitmap = CreateBitmap(width, height, 1, 32, pixels.as_ptr().cast());
        if bitmap.is_null() {
            return;
        }
        let window = CreateWindowExW(
            WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
            windows_sys::w!("STATIC"),
            windows_sys::w!("CoreCut — Starting"),
            WS_POPUP | SS_BITMAP,
            (GetSystemMetrics(SM_CXSCREEN) - width) / 2,
            (GetSystemMetrics(SM_CYSCREEN) - height) / 2,
            width,
            height,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null(),
        );
        if !window.is_null() {
            SendMessageW(window, STM_SETIMAGE, IMAGE_BITMAP as usize, bitmap as isize);
            ShowWindow(window, SW_SHOWNOACTIVATE);
            if IsWindowVisible(window) != 0 {
                log::info!("start: CoreCut splash visible ({width} x {height})");
            }
            let mut message = MSG::default();
            loop {
                while PeekMessageW(&mut message, std::ptr::null_mut(), 0, 0, PM_REMOVE) != 0 {
                    TranslateMessage(&message);
                    DispatchMessageW(&message);
                }
                if lifetime.recv_timeout(Duration::from_millis(32))
                    != Err(mpsc::RecvTimeoutError::Timeout)
                {
                    break;
                }
            }
            DestroyWindow(window);
            log::info!("start: CoreCut splash closed");
        }
        DeleteObject(bitmap);
    }
}
