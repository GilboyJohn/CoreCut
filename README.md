<p align="center">
  <img src="assets/icons/corecut_logo_256.png" alt="CoreCut mark" width="98" />
</p>

<h1 align="center">CoreCut</h1>
<p align="center"><strong>Cut a video, layer sound and export it at a new size without changing the timeline.</strong></p>
<p align="center">An open-source desktop editor built with Rust and Slint. Edit locally without an account.</p>

<p align="center">
  <a href="https://github.com/GilboyJohn/CoreCut/actions/workflows/ci.yml"><img src="https://github.com/GilboyJohn/CoreCut/actions/workflows/ci.yml/badge.svg" alt="Engine and library checks" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--or--later-53e2d7?labelColor=0c141b" alt="AGPL-3.0-or-later" /></a>
  <a href="#build-on-windows"><img src="https://img.shields.io/badge/build-Windows_x64-53e2d7?labelColor=0c141b" alt="Build for Windows x64" /></a>
  <a href="https://github.com/GilboyJohn/CoreCut/discussions"><img src="https://img.shields.io/badge/GitHub-Discussions-53e2d7?labelColor=0c141b" alt="GitHub Discussions" /></a>
</p>

<p align="center">
  <a href="https://github.com/GilboyJohn/CoreCut/releases/download/v0.2.15/CoreCut-0.2.15-Windows-x64-Setup.exe"><strong>Download for Windows x64</strong></a> ·
  <a href="https://github.com/GilboyJohn/CoreCut/releases/download/v0.2.15/CoreCut-0.2.15-Windows-x64-Portable.zip">Portable ZIP</a> ·
  <a href="#corecut-touch-preview">Try Touch</a> ·
  <a href="#build-on-windows">Build from source</a> ·
  <a href="#first-edit">Try a first edit</a> ·
  <a href="CONTRIBUTING.md">Contribute</a> ·
  <a href="https://github.com/GilboyJohn/CoreCut/issues/new/choose">Report a bug</a> ·
  <a href="CHANGELOG.md">What's new</a>
</p>

<p align="center">
  <a href="assets/editor.jpg"><img src="assets/editor.jpg" width="1000" alt="A selected eight-second portrait clip sits under the Feather drift and Gale in the trees waveforms. Effects are on the left and color adjustments on the right." /></a><br />
  <sub>The sound track switches from Feather drift to Gale in the trees. This earlier editor view predates the Share button beside Export.</sub>
</p>

## CoreCut Touch preview

[Open the editor](https://gilboyjohn.github.io/CoreCut/) on iPhone, iPad, Android, macOS, Linux or Windows. Choose **Try a sample**, pause the portrait preview, then use **Edit → Split** and **Export**. The web app installs from your browser. A [signed Android APK](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.1) works offline. See [installation, features and device limits](mobile/README.md).

<p align="center">
  <a href="assets/touch-home.png"><img src="assets/touch-home.png" width="285" alt="The Touch home screen shows a saved four-second Golden hour draft." /></a>
  <a href="assets/touch-editor.png"><img src="assets/touch-editor.png" width="285" alt="The portrait editor shows the sample, its title, playhead, track controls and export button." /></a><br />
  <sub>Choose the sample to open a local portrait project with an editable title and a slow zoom.</sub>
</p>

Touch 0.1.1 can render silent photo projects one frame at a time on devices with a compatible WebM encoder. The four-second sample produced 120 frames at 30 fps in an Android 15 emulator. Projects with video or audio still record in real time. Android WebView can close under memory pressure, so keep original media and check the duration and smoothness of each export.

Touch is a preview. It saves drafts locally and uses a different project format from the desktop editor. Close all editor tabs and reopen the hosted app online to pick up an update. Install a newer Android APK over the old version to keep drafts. [Desktop update and performance settings](studio/UPDATES.md) are separate.

## Get started on Windows

Use a 64-bit Windows PC with an **AVX2-capable processor** for this build.
Choose one download from [CoreCut 0.2.15 for Windows x64](https://github.com/GilboyJohn/CoreCut/releases/tag/v0.2.15).

- **Setup EXE** — Run the installer, choose a new writable folder and optionally
  add CoreCut to the Start menu. Open the editor from the last setup page or
  double-click `CoreCut.exe` in the installation folder.
- **Portable ZIP** — Extract the entire archive to a new writable folder.
  Open the `CoreCut` folder and double-click `CoreCut.exe`. Keep the DLLs,
  `portable` and `licenses` beside the editor.

The 0.2.15 Windows executables are unsigned. In PowerShell, run `Get-FileHash` on
the file you downloaded and compare the SHA-256 result with
[SHA256SUMS.txt](https://github.com/GilboyJohn/CoreCut/releases/download/v0.2.15/SHA256SUMS.txt).
If Windows reports a missing Visual C++ runtime, use
[Microsoft’s x64 redistributable](https://aka.ms/vc14/vc_redist.x64.exe).

On Home, create a project and try a [three-second edit](#first-edit).
Keep projects outside the app folder. Back up your projects, media and
portable settings before replacing a build. See [setup and removal](studio/windows/README.md).
On first launch, CoreCut uses the available CPU and RAM to select a preview
quality and proxy size. Change them in **Settings**. The preview does not
change export dimensions. A fresh profile checks GitHub for stable releases
on startup. You can disable this in Settings. The optional
[Windows update launcher](studio/UPDATES.md) downloads a separate portable
copy. From the source folder with Python 3.11 or later, run

```powershell
python -I -B studio/update_windows.py
```

The command prints the installed version folder under `%LOCALAPPDATA%\CoreCutUpdates`.
The 0.2.15 download installs `v0.2.15\CoreCut.exe` there. A repeat run checks
the executable and runtime DLLs before reusing that folder.
Optional speech and vision models download separately.

### Windows 0.2.16 release candidate

This candidate keeps the end of the audio track and brings short H.264
and HEVC exports closer to the selected bitrate. To check the audio, export a video
with sound through the last frame and play the final second. The audio
should continue through the end even when the encoder reorders frames.

The download links above still point to 0.2.15. The repository launcher
now checks the publisher before opening a download. Running
`python -I -B studio/update_windows.py --launch` against unsigned 0.2.15
leaves the editor closed. See the [update guide](studio/UPDATES.md) and
[Windows signing procedure](studio/windows/SIGNING.md).

## Highlights

| In the editor | Try this |
| --- | --- |
| Media and timeline | Search for a clip, drag it onto a track, trim it and split at the playhead. |
| Titles and captions | Add a text layer or generate captions with a local speech model. |
| Effects and transitions | Place **Heart Opening** between two clips or try **Rising Hearts** on one clip. |
| Sound effects | Open **Audio → Sound effects**, search for **Ribbon swipe** and add it at the playhead. |
| Templates | Mark media as replaceable, save the edit as a template and substitute new footage. |
| Share & sync | Move an editable project between computers on a private network, or follow the sender's saves. |
| Export | Render a 720p project at 1080p, then reopen the project at its original resolution. |

The [studio generators](studio/README.md) produce **50 transitions, 50 video
effects and 153 stereo sounds**. They run locally and need no catalog account.

## Continue editing on another computer

Open CoreCut 0.2.15 on both computers and connect them to the same trusted
private network. No account or cloud storage is required.

<p align="center">
  <a href="assets/sharing.png"><img src="assets/sharing.png" width="800" alt="The Receive tab in Share has a field for an invite, a destination folder and the Keep in sync option." /></a><br />
  <sub>Choose Share → Receive to set where the project goes and whether to follow later saves.</sub>
</p>

1. Open the project on the first computer. Select **Share → Send**. If you
   have several network adapters, choose the local address the other computers
   can reach. Select **Start sharing**, then **Copy invite**.
2. Send the invite privately. Anyone with the invite and network access can
   receive the saved timeline, all linked media in the bin and later saves.
   Share only material you have permission to distribute.
3. On another computer, choose **Share → Receive**, paste the invite and
   choose a writable local folder. Turn on **Keep in sync** to follow saves,
   or leave it off for a single copy. Choose **Get project → Open latest**.
   Other computers can use the same invite while the session is active.
4. Closing the panel leaves the session running. Use **Stop** to end it.
   Sharing also ends when the sender changes projects, quits or reaches one
   hour. Previous downloads stay on the receiving computers.

Each received save gets a separate project folder. Revisions in a session
share a sibling `Media` folder so a timeline-only edit reuses the footage.
Keep the group together. To continue from a newer save, open **Share → Open
latest**. Your local edits remain in the earlier revision. To send your edits
back, stop following, open your copy and start a new share in the other
direction. CoreCut does not merge edits.

See the [sharing guide](src/crates/corecut-sync/README.md) for supported
projects, privacy, storage limits and connection troubleshooting.

## Build on Windows

Install Git, Rust through rustup, Python 3.11 or newer, CMake, LLVM with
`libclang.dll`, and Visual Studio 2022 with the C++ desktop workload and a
Windows SDK. Use an x64 Developer PowerShell. The checkout pins Rust 1.95.0
in [rust-toolchain.toml](src/rust-toolchain.toml). The first build downloads
Rust dependencies and Skia.

For the portable layout, unpack these Windows x64 dependencies outside the
checkout. Substitute your own directories in the commands below.

- [FFmpeg 8.1 LGPL shared](https://github.com/BtbN/FFmpeg-Builds/releases) with
  `bin`, `include`, `lib` and `LICENSE.txt` under one directory.
- [ONNX Runtime 1.28.0](https://github.com/microsoft/onnxruntime/releases/tag/v1.28.0)
  with `onnxruntime.lib`, `onnxruntime.dll` and
  `onnxruntime_providers_shared.dll` in the selected native directory.

```powershell
git clone https://github.com/GilboyJohn/CoreCut.git
Set-Location CoreCut
python -m venv .venv
$python = (Resolve-Path .venv/Scripts/python.exe).Path
& $python -m pip install numpy

$env:FFMPEG_DIR = 'C:\tools\ffmpeg-lgpl-shared'
$env:LIBCLANG_PATH = 'C:\Program Files\LLVM\bin'
$env:ORT_LIB_LOCATION = 'C:\tools\onnxruntime-win-x64-1.28.0\lib'
$env:ORT_PREFER_DYNAMIC_LINK = '1'
$env:PATH = "$env:FFMPEG_DIR\bin;$env:ORT_LIB_LOCATION;$env:PATH"
$env:CARGO_PROFILE_DEV_DEBUG = '0'

Push-Location src
cargo build --locked -p corecut --bin corecut -p corecut-cli --bin corecut-cli
if ($LASTEXITCODE) { Pop-Location; throw 'Build failed' }
$target = (cargo metadata --format-version 1 --no-deps | ConvertFrom-Json).target_directory
Pop-Location
```

Assemble a writable directory outside the checkout. This step generates the
studio library and copies the runtime DLLs. Each run needs a fresh output path.

```powershell
$out = Join-Path $env:LOCALAPPDATA ("CoreCut-" + [guid]::NewGuid())
& $python -B studio/package_windows.py --engine "$target/debug/corecut.exe" --onnx $env:ORT_LIB_LOCATION --ffmpeg $env:FFMPEG_DIR --output $out
if ($LASTEXITCODE) { throw 'Packaging failed' }
& "$out/CoreCut.exe"
```

Keep the `portable` directory beside the executable. It can contain personal
settings and recent projects after launch. Keep that folder out of pull requests.

For the optimized Windows build, run `cargo build --locked --profile app -p corecut --bin corecut`
in `src` and use `$target/app/corecut.exe` in the packaging command. The 0.2.15
build sets `CARGO_PROFILE_APP_LTO=off` and uses Rust’s `--remap-path-prefix`
to keep local paths out of the executable. The static speech library targets
AVX2 on the release machine. Supply `--licenses` with a directory
of reviewed `.txt` notices including `README.txt` for the exact libraries you
ship. Follow the [installer build and verification steps](studio/windows/README.md)
before distributing a package.

## First edit

1. Create a project at 1280 × 720 and 30 fps. Bring your own clip or
   [generate a three-second sample](CONTRIBUTING.md#try-a-three-second-edit).
2. Choose **Import**. Drag the clip from Media to the timeline and press
   **Space** to play it.
3. Select a clip to edit it. Click empty space to return to project details.
4. Open **Export**, choose the output size and save a copy. Play the file
   through to check the last frame and audio.

### Reopen the original timeline

<p align="center">
  <a href="assets/home.jpg"><img src="assets/home.jpg" width="800" alt="Home shows one recent portrait project below the Create project and Open project controls." /></a><br />
  <sub>Choose the project thumbnail on Home to resume editing. The Windows release adds Share to the title bar shown here.</sub>
</p>

Export a 720p project at 1080p, then reopen the project. Click beside the clips
to see the original timeline size in **Details**. Check the exported file’s
dimensions separately in your media player.

## Contributing

Start with a [reproducible report](CONTRIBUTING.md#report-an-editing-problem) or
a [focused pull request](CONTRIBUTING.md#open-a-pull-request). Read the
[contribution guide](CONTRIBUTING.md) and [code of
conduct](CODE_OF_CONDUCT.md). The [engine guide](src/README.md) maps the
crates and explains how to drive the editor from the command line.

- [Report a bug](https://github.com/GilboyJohn/CoreCut/issues/new?template=bug_report.yml) with a small reproducible edit.
- [Suggest a feature](https://github.com/GilboyJohn/CoreCut/issues/new?template=feature_request.yml) and describe the editing task.
- [Ask a question](https://github.com/GilboyJohn/CoreCut/discussions) or improve a [translation](src/crates/corecut/locales).
- [Report a security issue privately](SECURITY.md). Keep sensitive details out of public issues.

To work on the library without building the desktop app, clone the repository,
install NumPy in a Python environment, then run these commands from the root.

```powershell
python -B -m unittest discover -s studio -v
python -B scripts/locales.py --check
python -B scripts/models.py --check
```

## API schema

The [API contract](src/crates/corecut-api/src/contract.rs) describes requests,
responses, events and errors. The [CLI](src/crates/corecut-cli) can process
JSON-RPC on standard input. See the [automation examples](src/README.md#driving-corecut-without-the-window).

## License

CoreCut is free software under the [GNU Affero General Public License, version
3 or later](LICENSE), without warranty. See [source and attribution](NOTICE.md)
and [third-party notices](THIRD_PARTY_NOTICES.md) for copyright, changes and
component licenses. The example footage uses a [photograph by Sou Jest](https://unsplash.com/photos/2v921tlqdXE).
