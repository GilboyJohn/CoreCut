// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Jareer Abdullah and Concat contributors

//! The editor window as a program: what a desktop launches.
//! Everything is in the library; see `lib.rs`.

// Hide the console window on Windows in portable builds as well.
#![cfg_attr(windows, windows_subsystem = "windows")]

mod launch;

use launch::Launch;

fn install_local_effects() {
    if let Ok(dirs) = corecut_host::AppDirs::locate() {
        let refused = corecut_effects::Catalogue::install(&corecut_effects::Sources {
            own: &dirs.effects(),
            library: &corecut_host::packs::effects(&dirs),
            carried: None,
            recalled: &corecut_host::packs::recalled(&dirs),
        });
        for error in refused.all() {
            log::warn!("effects: a package was not loaded: {error}");
        }
    }
}

fn main() -> Result<(), slint::PlatformError> {
    // First of all, so that even `--version` says where it crashed if it
    // does: v0.2.7-rc.4's Windows on ARM build died there with nothing
    // but an exit code (#326). It writes to standard error until the log
    // opens, and to both after.
    corecut_host::crash::catch();
    let launch = launch::parse(std::env::args_os().skip(1));
    // Before the log, the GPU and the window: all this proves is that the
    // executable and the libraries it links were loaded, and it should
    // prove nothing else. A write that fails - a closed pipe, a GUI build
    // with no standard output - is not a reason to panic.
    if launch == Ok(Launch::Version) {
        use std::io::Write;
        let _ = writeln!(std::io::stdout(), "corecut {}", env!("CARGO_PKG_VERSION"));
        return Ok(());
    }
    // The packaged speech runtime requires AVX2. A Store install can reach
    // PCs outside our hardware target, including emulated x64 environments.
    #[cfg(all(windows, target_arch = "x86_64", feature = "microsoft-store"))]
    if !std::is_x86_feature_detected!("avx2") {
        let error = slint::PlatformError::Other(
            "CoreCut requires an x64 processor with AVX2 for its built-in speech engine. This computer does not report AVX2 support.".into(),
        );
        corecut::report_startup_failure(&error);
        return Err(error);
    }
    if let Ok(Launch::SmokeImport(ref draft, ref location)) = launch {
        use std::io::Write;
        install_local_effects();
        let imported =
            corecut_host::capcut::import(draft, location).map_err(slint::PlatformError::Other)?;
        let _ = writeln!(std::io::stdout(), "{}", imported.project.path);
        return Ok(());
    }
    // The API's contract, for a client generator or the docs: no log, no
    // GPU, nothing on standard output but the document.
    if launch == Ok(Launch::Schema) {
        use std::io::Write;
        let text = serde_json::to_string_pretty(&corecut_api::contract_schema())
            .map_err(|error| slint::PlatformError::Other(error.to_string()))?;
        let _ = writeln!(std::io::stdout(), "{text}");
        return Ok(());
    }
    // The window's own helper: it opens the system's encoders so the
    // window does not have to, and a driver that crashes under one takes
    // this process down instead. No log, so a helper that dies leaves no
    // crash for the next launch to find, and nothing on standard output
    // but its answers.
    // Risky work in a process of its own: its log to standard error, which
    // the window copies into its own, and its answers on standard output.
    if let Ok(Launch::Worker(job)) = &launch {
        let _ = corecut_host::logs::open_console(None);
        // An export's frames are waited for here, on a GPU that may hang:
        // written down as the window's are (see `corecut_host::gpu_hang`).
        if let Ok(dirs) = corecut_host::AppDirs::locate() {
            corecut_host::gpu_hang::install(&dirs);
        }
        let table = [
            corecut_worker::entry::<corecut_host::export_apart::Export>(),
            corecut_worker::entry::<corecut_speech::apart::Transcribe>(),
            corecut_worker::entry::<corecut_speech::apart::Speak>(),
        ];
        let status = corecut_worker::serve(&table, job);
        // Its last lines, out to the window before the process goes:
        // the console writes them from a thread of its own.
        log::logger().flush();
        std::process::exit(status);
    }
    // This program serves export workers (the table above), so the
    // exports its API starts - an agent's, a script's - run in one too, as
    // the Export sheet's do (#762).
    if let Ok(program) = std::env::current_exe() {
        corecut_host::export_apart::serve_from(program);
    }
    if launch == Ok(Launch::ProbeEncoders) {
        corecut_media::encode::apart::answer();
        return Ok(());
    }
    // Before the log and the window too: what this proves is that whisper's
    // CPU kernels load on this CPU, and nothing else should be in the way.
    if launch == Ok(Launch::WhisperCpu) {
        use std::io::Write;
        let cpu = corecut_speech::transcribe::cpu_backend().map_err(slint::PlatformError::Other)?;
        let _ = writeln!(std::io::stdout(), "whisper runs on {cpu}");
        return Ok(());
    }
    // An agent's MCP server: no window, no GPU, and standard output kept
    // for the protocol alone. The engine's log goes to standard error,
    // which the agent's client shows; not to a file, where every agent
    // session would push one of the window's own logs out of the folder.
    if let Ok(Launch::Mcp(mode)) = launch {
        let mode = mode
            .or_else(|| {
                std::env::var("CORECUT_MCP_MODE")
                    .ok()
                    .and_then(|word| corecut_mcp::Mode::parse(&word))
            })
            .unwrap_or_default();
        let _ = corecut_host::logs::open_console(None);
        // The imported effects and looks, as the window has them: an
        // agent's export of an edit that uses one drew it without.
        // Without the window's shader trial, which needs its device; a
        // package that hangs here hangs this server, not an editor.
        install_local_effects();
        let served = corecut_mcp::run(mode).map_err(|error| {
            log::error!("api: the MCP server for an agent stopped: {error}; CoreCut exits");
            slint::PlatformError::Other(error)
        });
        log::logger().flush();
        return served;
    }
    // A desktop's console is its standard error, which a packaged build
    // has wired to nowhere; hence the file underneath it.
    corecut::open_logging(None);
    // A failure here is the one this binary would otherwise swallow: with
    // no console, the runtime's "Error: ..." on standard error is lost.
    // upstream issue #135
    let launch = launch
        .map_err(slint::PlatformError::Other)
        .inspect_err(corecut::report_startup_failure)?;
    match launch {
        Launch::Normal(project) => {
            corecut::run_with_project(project).inspect_err(corecut::report_startup_failure)
        }
        Launch::Software => {
            corecut::draw_in_software();
            corecut::run_with_project(None).inspect_err(corecut::report_startup_failure)
        }
        // Logged and returned, never put up in a dialog: a smoke run is a
        // machine's, and a modal box with nobody to press OK would hang it
        // rather than fail it. Returning the error exits non-zero.
        Launch::Smoke => corecut::smoke().inspect_err(|error| {
            log::error!("smoke: could not start: {error}");
        }),
        Launch::SmokeExport(clip) => corecut::smoke_export(clip).inspect_err(|error| {
            log::error!("smoke: could not start: {error}");
        }),
        // Answered above, before the log was opened.
        Launch::Version
        | Launch::SmokeImport(_, _)
        | Launch::Schema
        | Launch::WhisperCpu
        | Launch::Mcp(_)
        | Launch::ProbeEncoders
        | Launch::Worker(_) => Ok(()),
    }
}
