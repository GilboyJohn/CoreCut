<p align="center">
  <img src="website/assets/corecut_logo_256.png" alt="CoreCut mark" width="98" />
</p>

<h1 align="center">CoreCut</h1>
<p align="center"><strong>Cut a video, layer sound and export it at a new size without changing the timeline.</strong></p>
<p align="center">A free, open-source CapCut alternative for Windows, with an Android and web preview. Edit locally without an account.</p>
<p align="center">Maintained by <strong><a href="https://github.com/GilboyJohn">Gilbert John Maskarino</a></strong> · <a href="NOTICE.md">Project credits</a></p>

<p align="center">
  <a href="https://github.com/GilboyJohn/CoreCut/actions/workflows/ci.yml"><img src="https://github.com/GilboyJohn/CoreCut/actions/workflows/ci.yml/badge.svg" alt="Engine and library checks" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--or--later-53e2d7?labelColor=0c141b" alt="AGPL-3.0-or-later" /></a>
  <a href="#build-on-windows"><img src="https://img.shields.io/badge/build-Windows_x64-53e2d7?labelColor=0c141b" alt="Build for Windows x64" /></a>
  <a href="https://github.com/GilboyJohn/CoreCut/discussions"><img src="https://img.shields.io/badge/GitHub-Discussions-53e2d7?labelColor=0c141b" alt="GitHub Discussions" /></a>
</p>

<p align="center">
  <a href="https://corecut.org/touch/"><strong>Try a sample in your browser</strong></a> ·
  <a href="https://corecut.org/">Website</a> ·
  <a href="https://corecut.org/#downloads">All platforms</a> ·
  <a href="https://apps.microsoft.com/detail/9npntb7nlzzc"><strong>Get CoreCut on Microsoft Store</strong></a> ·
  <a href="https://github.com/GilboyJohn/CoreCut/releases/download/v0.2.22/CoreCut-0.2.22-Windows-x64-Setup.exe">Manual setup</a> ·
  <a href="https://github.com/GilboyJohn/CoreCut/releases/download/v0.2.22/CoreCut-0.2.22-Windows-x64-Portable.zip">Portable ZIP</a> ·
  <a href="#corecut-mobile-preview">Try CoreCut Mobile</a> ·
  <a href="#build-on-windows">Build from source</a> ·
  <a href="#first-edit">Try a first edit</a> ·
  <a href="CONTRIBUTING.md">Contribute</a> ·
  <a href="https://github.com/GilboyJohn/CoreCut/issues/new/choose">Report a bug</a> ·
  <a href="CHANGELOG.md">What's new</a> &middot;
  <a href="https://www.facebook.com/profile.php?id=61598230499934">Facebook</a> &middot;
  <a href="https://www.youtube.com/@CoreCutOrg">YouTube</a>
</p>

<p align="center">
  <a href="assets/corecut-tour.gif"><img src="assets/corecut-tour.gif" width="640" alt="CoreCut tour showing desktop audio and video tracks, color controls, and a mobile edit from template to MP4 export." /></a><br />
  <sub>Earlier Windows and mobile builds in 30 seconds. Import a draft, adjust its color, split a clip and export an MP4. The source screenshots below show the updated timeline.</sub>
</p>

<p align="center">
  <a href="assets/windows-home.png"><img src="assets/windows-home.png" width="1000" alt="CoreCut Home with Create project, local draft import and seven square project previews." /></a><br />
  <sub>Choose Import latest draft or select a project cover. Check for updates opens the Version panel from Home.</sub>
</p>

<p align="center">
  <a href="assets/windows-editor.png"><img src="assets/windows-editor.png" width="800" alt="The Windows editor opens the Harbor project with an empty timeline, an Import button in Media and the player above the editing tools." /></a><br />
  <sub>In the Windows source build, choose Import and drag a clip onto the first track. The player shows the frame under the playhead.</sub>
</p>

## Try a four-second edit

Open the [web editor](https://corecut.org/touch/) and choose **Try a sample**.
Add a title, play the clip and export. See how the title looks in your saved
file. [Tell us about your first edit](https://github.com/GilboyJohn/CoreCut/discussions/2)
and where you got stuck. Keep personal footage and file paths private.

In the web editor, an MP4 or GIF export can pause when you switch tabs.
Return to the same open tab to resume. For live WebM recording, keep the
editor visible. See [export settings and limits](mobile/README.md#set-output-quality-or-make-a-gif).

## Choose your download

On [CoreCut downloads](https://corecut.org/#downloads), choose **Get it from Microsoft Store**
on the Windows card to [install CoreCut](https://apps.microsoft.com/detail/9npntb7nlzzc) and
receive updates through the Store. Expand **GitHub downloads** for the standalone
Windows installer, portable ZIP and checksums. The other cards link to the signed
Android preview and the CoreCut Mobile web app. On macOS and
Linux you can install CoreCut Mobile from a browser or [serve the web ZIP locally](mobile/README.md#run-locally).
Both platforms use the same web build.

Each GitHub download shows **Updated** below the version, using the day GitHub published
that release in UTC. Android and the web editor share a release date.
The page checks GitHub for complete Windows and CoreCut Mobile downloads separately.
It refreshes when opened and every five minutes while visible. A missing file
keeps the previous installer, ZIP, checksums and release notes together. With
JavaScript disabled, use the verified links included in the page.

The download cards count GitHub release files across versions. Windows includes
Setup and portable ZIPs. Store installations are excluded. Android counts APKs. The web ZIP runs on several
operating systems, so it has one shared total. Repeat downloads count each
time. Opening the web editor doesn't count as a download. If GitHub is
unavailable, the page shows the last successful check for up to 24 hours.

<p align="center">
  <a href="assets/website-downloads.png"><img src="assets/website-downloads.png" width="800" alt="The Windows card links to Microsoft Store between the web editor and Android downloads." /></a><br />
  <sub>The Store link and the optional GitHub files work with JavaScript turned off.</sub>
</p>

## Web editor

[Open the web editor](https://corecut.org/touch/) or [run it locally](mobile/README.md#run-locally). Choose **Try a sample** to open a four-second project. On a wide screen with a mouse or trackpad, select a clip and use the tools beside the canvas. Drag the clip’s edge to trim it or right-click for more actions. Open the same site and browser profile each time to find saved drafts.

Pause playback and hover over a filter to preview it. Zoom the timeline beside the playback clock or import subtitles to search and cut footage by caption. Use **Export** to save a frame or render the project.

The hosted editor and [GitHub Pages](https://gilboyjohn.github.io/CoreCut/) use the same layout. Each site keeps its own drafts. The offline ZIP also adapts to wide screens. The Android app keeps the compact editor.

<p align="center">
  <a href="mobile/assets/web-sample.png"><img width="1000" src="mobile/assets/web-sample.png" alt="After midnight over a city skyline, split clips, soundtrack and text layers in the dark editor." /></a><br />
  <sub>Add a title to the second shot and play across the cut. Select the title or either clip to keep editing.</sub>
</p>

### Build a two-line title

Windows 0.2.22 and CoreCut Mobile both include 160 two-line text designs and 160 bundled font families.

1. In the Windows source build, choose **Text → Openers → City Limits**. In the [browser or Android editor](mobile/README.md#design-titles-and-save-a-brand-kit), search for **City Limits** in Text templates.
2. Replace the heading with **CITY LIGHTS**. The subtitle keeps its own size and placement. In the browser, choose **Add text layers** to put both lines on the timeline together.
3. Reopen the project and export a frame. The type travels with the editor, so the same fonts are available offline.

<p align="center">
  <a href="assets/windows-title-openers.png"><img src="assets/windows-title-openers.png" width="696" alt="Windows Text panel showing sixteen two-line designs in Openers, with City Limits at the top left." /></a><br />
  <sub>Choose a starting design from the Windows Text panel.</sub>
</p>

<p align="center">
  <a href="assets/windows-title-frame.png"><img src="assets/windows-title-frame.png" width="640" alt="A decoded frame reads CITY LIGHTS in white with a small cyan subtitle on a dark background." /></a><br />
  <sub>The reopened sample exported with the revised heading in Coda and its original subtitle.</sub>
</p>

[Font sources and licenses](mobile/www/title-fonts.txt) · [Template data](mobile/title-catalog.json) · [Preview the compact gallery](mobile/assets/title-openers.png)

### See what’s loading

Open **Audio** in the web editor for the first time. If the sound library takes a moment, rows mark where the covers and titles will appear. You can switch tools while it loads. Recent projects, thumbnails and the Brand kit use the same treatment. Progress meters and cancellation controls remain available.

<p align="center">
  <a href="mobile/assets/loading-sounds.png"><img src="mobile/assets/loading-sounds.png" width="800" alt="CoreCut shows four loading rows in Audio beside the sample preview and timeline." /></a><br />
  <sub>Audio reserves space for the pending catalog while the current edit stays visible. <a href="mobile/assets/loading-sounds.gif">Watch the rows fill in.</a></sub>
</p>

The website also reserves space for article images, the sample player, download counts and media tool results. Download links work while counts load. The shimmer stops after three passes. With reduced motion enabled the shapes stay still. See the [mobile example and local checks](mobile/README.md#loading-saved-projects).

### Make a title card in the browser

Open [CoreCut](https://corecut.org/touch/) on a large screen with a mouse or [run it locally](mobile/README.md#run-locally). In **Create new**, choose **16:9**. Choose **City countdown** in **Elements** and **Pocket Sun** in **Audio**. Split at two seconds, give the second shot an **Aurora** entrance, then add a heading. The [four-second example](mobile/README.md#make-a-four-second-title-card) includes the exact export settings.

Browse 124 visual elements, 220 text designs, 99 effect choices, 88 transitions and 80 filters. Try [a storyboard](mobile/README.md#try-a-storyboard) from the 1,124 layouts or append it to your current project. Keep up to 12 local brand kits and save selected media and presets for use in another draft. Search timed captions, review changes to repeated words and save the edited transcript. These panels use the wide browser layout. Windows 0.2.22 and the Mobile 0.1.17 downloads have separate release schedules. The editor uses CapCut Sans Text if available locally, with [Inter](mobile/www/inter-license.txt) bundled for offline use. Project titles retain their own fonts.

[Timeline controls](mobile/README.md#timeline-controls) work with a mouse or keyboard. Press **Ctrl+B** to cut, **F** for a freeze frame or **?** for illustrated shortcuts. For speech, choose [built-in English](mobile/README.md#caption-the-edited-audio) and review the words and timing before you export. The model and runtime add about 43 MiB to the offline download.

<p align="center">
  <a href="mobile/assets/timeline-controls.png"><img src="mobile/assets/timeline-controls.png" width="800" alt="Night train diary in the editor with a selected picture, resize handles, clip controls and the timeline." /></a><br />
  <sub>Select a shot to edit it. Above the timeline, clip tools sit on the left, playback and timecode stay centered, and zoom sits on the right.</sub>
</p>

See [the wide web editor guide](mobile/README.md#wide-web-editor) for project setup, shortcuts, caption editing and browser limits.

<a id="corecut-touch-preview"></a>

## CoreCut Mobile preview

**CoreCut Mobile 0.1.20** adds [update controls](mobile/README.md#update-touch). Install the signed APK over your previous copy once. Under **Me → Settings → Updates**, choose whether to check GitHub automatically, download over Wi-Fi or install when idle. Android can ask for approval. In a browser you can opt into automatic reloads on Home.

<p align="center">
  <a href="mobile/assets/mobile-updates.png"><img src="mobile/assets/mobile-updates.png" width="290" alt="Android update settings with Wi-Fi downloads selected and automatic installation off." /></a>
  <a href="mobile/assets/web-updates.png"><img src="mobile/assets/web-updates.png" width="290" alt="Web update settings showing the optional Home reload and update prompts." /></a><br />
  <sub>Check the installed version under Me → Settings → Updates. Android controls installation. The browser can reload on Home after the editor closes.</sub>
</p>

**Phone editing.** [Open the phone timeline guide](mobile/README.md#edit-one-clip) to choose a Library cover, snap to cuts and set an entrance between clips. Check the first line under **Auto captions**, then add the captions and play the edit. The preview prepares that first frame during review.

**Local diagnostics.** Under **Me → Settings → Error log**, [review a report](mobile/README.md#review-an-error-report) before opening a public GitHub issue. Your media, project names and raw error messages stay out of the draft.

Tap a clip to open its [editing tools](mobile/README.md#edit-one-clip). Pinch the timeline or use the fixed zoom buttons beside the ruler. Drag a cyan handle to change where a video starts or ends. Split at the playhead, trim, change speed or duplicate without leaving the timeline. Tap **Back** to return to project tools. For a distinct foreground, try **Remove background → Subject** and tap the object to keep. Check the edges during movement.

**Mobile preview performance.** On slower devices, choose **Me → Settings → Preview quality → Economy** for a 360p preview at up to 15 fps. [Try a still photo with timed captions](mobile/README.md#preview-performance). Export resolution stays independent.

[Move a compatible CapCut edit into CoreCut Mobile](mobile/README.md#move-a-capcut-edit-into-corecut-mobile). Review the import, select the originals and save a new editable project. Check the result before sharing. Masks and privacy blurs do not transfer.

<p align="center">
  <a href="mobile/assets/review.png"><img src="mobile/assets/review.png" width="285" alt="CoreCut Mobile lists the required file and warns about unsupported masks before import." /></a><br />
  <sub>Check which original media to select before saving an editable copy.</sub>
</p>

[Open the editor](https://gilboyjohn.github.io/CoreCut/) on iPhone, iPad, Android, macOS, Linux or Windows. On **Edit**, choose **New video**, **Edit photo** or **Try a sample**. Open **Templates → Sunset drive → Try template**, then choose **Effects → Vignette → Apply**. Drag the filmstrip under the playhead and use **Export** to save the five-second edit.

<p align="center">
  <a href="assets/touch-home.png"><img src="assets/touch-home.png" width="285" alt="CoreCut Mobile showing an animated winter scene, New video, Edit photo and four sample templates." /></a>
  <a href="assets/touch-editor.png"><img src="assets/touch-editor.png" width="285" alt="Sunset drive in the portrait editor with a centered playhead and a purple Vignette track." /></a><br />
  <sub>On <a href="mobile/README.md#swipe-through-editing-ideas">Mobile 0.1.17</a>, swipe through four scenes on Edit. Scroll down to pin the video and photo shortcuts above the tool grid.</sub>
</p>

In the [Mobile preview](mobile/README.md#pick-shots-and-try-autocut), search **Templates** for **Two step** to compare 20 cuts. Choose **Try template** to edit the sample or **Use template** to replace the shots. For a still, choose **Edit photo**, adjust the picture and save a PNG. **Me → Settings** remembers your preferred video format on this device.

<p align="center">
  <a href="mobile/assets/templates.png"><img src="mobile/assets/templates.png" width="260" alt="Portrait sample templates with search, filters and Auto cut." /></a>
  <a href="mobile/assets/photo-editor.png"><img src="mobile/assets/photo-editor.png" width="260" alt="A sunset in Edit photo with the HD size selector and Save action." /></a>
  <a href="mobile/assets/me.png"><img src="mobile/assets/me.png" width="260" alt="The fictional River Films profile shows locally available projects, templates and looks." /></a><br />
  <sub>Try an editable cut, save a still or find a favorite project. <a href="mobile/README.md#set-up-this-device">Set up your preferences</a>.</sub>
</p>

Open **Templates → Split screen** and select **Split screen · 4**. Choose **Try template**, tap the clip, then choose **Edit → Replace a pane → Photo 2** and pick a local video. The other three panes stay in place. You can also start with one of 24 sequences, or use a saved layout. The launch animation stops on tap and respects reduced motion.

<p align="center">
  <a href="mobile/assets/split-templates.png"><img src="mobile/assets/split-templates.png" width="252" alt="CoreCut Mobile showing the split-screen gallery and pane counts." /></a>
  <a href="mobile/assets/video-grid.png"><img src="mobile/assets/video-grid.png" width="252" alt="A mix of video and still photos in the mobile editor." /></a><br />
  <sub>Combine photos and videos in two to nine panes. Replace one pane without disturbing the rest.</sub>
</p>

Try a vertical template preview, replace a single shot, and edit individual captions under the playhead. Try the [web editor](https://corecut.org/touch/) or [run it locally](mobile/README.md#run-locally).

<p align="center">
  <a href="mobile/assets/template-reel.png"><img src="mobile/assets/template-reel.png" width="268" alt="Template preview with the Use template button." /></a>
  <a href="mobile/assets/review-slots.png"><img src="mobile/assets/review-slots.png" width="268" alt="Editable shot positions before opening the timeline." /></a>
  <a href="mobile/assets/caption-segments.png"><img src="mobile/assets/caption-segments.png" width="268" alt="A selected caption exposes split and style controls." /></a><br />
  <sub>Use the built-in scenes or bring your own footage. Each caption stays editable.</sub>
</p>

Open **Library** to search, favorite, rename or restore projects from Trash. Find playback quality and update checks under **Me → Settings**. Preview **Auto enhance** on a clip and compare it with the original before applying. Use **Export → Back up project** to save a passphrase-protected copy with the original media, then **Me → Restore backup** on another device. See the [CoreCut Mobile walkthrough and device limits](mobile/README.md).

CoreCut Mobile can render silent photo projects one frame at a time on devices with a compatible WebM encoder. The four-second sample produced 120 frames at 30 fps in an Android 15 emulator. Projects with video or audio still record in real time. Android WebView can close under memory pressure, so keep original media and check the duration and smoothness of each export.

The [CoreCut Mobile 0.1.17 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.17) saves drafts locally in its own format. If you’re on 0.1.1 or earlier, open the hosted editor online, let it download the update, close all its tabs and reopen it once. Future web updates offer **Update now** or **Later** when work is saved. Recheck in **Settings**. Reloading clears undo history.

<p align="center">
  <a href="mobile/assets/update.png"><img src="mobile/assets/update.png" width="285" alt="The update dialog over the Golden hour sample offers Later and Update now." /></a>
  <a href="mobile/assets/updates-settings.png"><img src="mobile/assets/updates-settings.png" width="285" alt="CoreCut Mobile Settings includes the manual check for web updates." /></a><br />
  <em>Defer a web update while editing, then check again from Settings.</em>
</p>

The standalone Android app stays offline. Open its **Settings** to view releases in your browser and install the newer APK over your existing app. [Desktop update and performance settings](studio/UPDATES.md) are separate.

## Get started on Windows

Use a 64-bit Windows PC with an **AVX2-capable processor** for this build.
For automatic updates, install [CoreCut from Microsoft Store](https://apps.microsoft.com/detail/9npntb7nlzzc). Check **Library** in the Store for updates. Microsoft publishes each update after certification.

For a standalone copy, choose one download from [CoreCut 0.2.22 for Windows x64](https://github.com/GilboyJohn/CoreCut/releases/tag/v0.2.22).

- **Setup EXE** — Save your work, close CoreCut and run Setup. Check the detected
  folder and version. Choose **Replace the earlier version and keep my data**
  or install a separate copy. Launch CoreCut from the Start menu.
- **Portable ZIP** — Extract the entire archive to a new writable folder.
  Open the `CoreCut` folder and double-click `CoreCut.exe`. Keep the DLLs,
  `portable` and `licenses` beside the editor.

**GitHub downloads require manual installation.** Both the standalone installer and CoreCut.exe are unsigned.
Windows may show **Unknown publisher**. In PowerShell, open the download
folder and run the command for your file.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\CoreCut-0.2.22-Windows-x64-Setup.exe
Get-FileHash -Algorithm SHA256 -LiteralPath .\CoreCut-0.2.22-Windows-x64-Portable.zip
```

Check the SHA-256 result against the matching filename in
[SHA256SUMS.txt](https://github.com/GilboyJohn/CoreCut/releases/download/v0.2.22/SHA256SUMS.txt).
Stop if the values differ. A matching checksum alone cannot establish publisher identity.
If Windows reports a missing Visual C++ runtime, use
[Microsoft’s x64 redistributable](https://aka.ms/vc14/vc_redist.x64.exe).

**Upgrading to Windows 0.2.22**

Close CoreCut and check the version and folder shown by Setup. When it
recognizes an earlier installation, **Replace the earlier version and keep
my data** is selected. Setup checks the copied data and keeps a backup
beside the original folder. The app keeps its path, even if that folder
has an older version in its name. Choose **Keep both** to install separately.
See [upgrade and recovery](studio/windows/README.md#upgrade-to-0222)
for portable folders, older releases and safety checks.

On Home, create a project and try a [three-second edit](#first-edit).
Keep projects outside the app folder. Back up your projects, media and
portable settings before replacing a build. See [setup and removal](studio/windows/README.md).
On first launch, CoreCut uses the available CPU and RAM to select a preview
quality and proxy size. Change them in **Settings**. The preview does not
change export dimensions. A fresh standalone profile checks GitHub for stable releases
on startup. You can disable this in Settings. The optional
[Windows update launcher](studio/UPDATES.md) downloads a separate portable
copy. From the source folder with Python 3.11 or later, run

```powershell
python -I -B studio/update_windows.py
```

The command prints the installed version folder under `%LOCALAPPDATA%\CoreCutUpdates`.
The 0.2.22 download installs `v0.2.22\CoreCut.exe` there. A repeat run checks
the executable and runtime DLLs before reusing that folder.
Windows 0.2.22 includes Whisper Tiny English for offline captions. Additional speech and vision models download separately.

### Windows 0.2.22

- **Choose an export folder.** Open Export and browse to a different folder, or change the default in Settings. Selecting a folder updates the destination. Cancel leaves it unchanged.
- **Check the track before deleting it.** Open the track menu, choose Delete and read the clip count. Choose Cancel to keep the track or Delete to remove it. Undo restores the track and its clips.
- **Recover a black preview after import.** If a CapCut draft uses the same MP4 for picture and separate original sound, use **Import from CapCut** again with the original draft. Open the new copy and check the video and audio tracks separately. The earlier CoreCut project stays intact. Edits made in that copy do not transfer automatically.

<p align="center">
  <a href="assets/delete-track.png"><img src="assets/delete-track.png" width="530" alt="Delete track confirmation with separate Delete and Cancel buttons"></a><br>
  <sub>An empty track can be removed without erasing any clips. Cancel keeps it.</sub>
</p>

### Earlier Windows improvements

- **Get the next installer.** Choose **Check for updates** on Home. For a newer stable version, **Download** checks the installer and shows it in File Explorer. You decide when to run it.
- **Organize your work.** Right-click a project to rename it, duplicate it or remove its shortcut. Recover removed shortcuts in Trash. Duplicates link to the same media.
- **Bring your shortcuts.** Preview compatible local CapCut bindings in **Settings → General → Shortcuts** before applying them.

- **Reopen a shared edit.** Follow now checks for missing linked media and requests a fresh copy. To include an external change that preserves a file's date and size, allow time for the background check or restart sharing.
- **Review an imported draft.** In Windows 0.2.22, use **Import from CapCut** on a saved local draft. Open each timeline and check the first, middle and last frames of a title. You can edit the lettering, outline, motion and fades. [Check masks and transitions](docs/migration.md#check-the-result) against an export from the original editor before sharing.
- **Try the timeline.** Right-click a clip or track, check the stereo meters beside the player clock and scroll around the main picture row. Hover over a storyboard to preview it.

- **Resize during playback.** CoreCut groups timeline redraws while you drag a window edge and applies the final size when you stop. It defers missing effect previews during playback. Large projects and high-resolution clips can still drop frames.
- **Recover a detached player.** If a display disconnects or its scaling changes, CoreCut checks whether the title bar is reachable and moves the player into view when needed. [Learn the player controls](#edit-from-the-timeline-toolbar).
- **Check an imported mask.** CoreCut reads more numeric shape keyframes from local CapCut drafts and keeps each curve with its mask. Review [what carries over](#what-carries-over), especially for privacy blurs.
- **Verify an export.** CoreCut checks the destination and confirms a nonempty file after writing it. The export process can finish closing in the background. [Play the saved video](#review-an-export) to check the picture and sound.

The installer and CoreCut.exe are **unsigned**. Install this release manually.
Automatic installation requires matching trusted publishers. The portable
launcher also refuses to start this unsigned build with `--launch`.
See the [update guide](studio/UPDATES.md) and
[Windows signing procedure](studio/windows/SIGNING.md).

### Try the Windows source build

While media, transcripts or previews load, CoreCut reserves space for them. The highlight stops after three passes. Turn off Windows animation effects to keep it still. Progress and Cancel stay available during long operations.

Windows 0.2.22 includes these features. You can also [build and package the editor](#build-on-windows).

**Practice a split or zoom.** On Home, choose **Keyboard shortcuts**, or open **Settings → General → Shortcuts**. Select **Split at playhead** or **Zoom in**, then choose **Play**. The demonstration stays still until you start it and leaves your project unchanged. With the selector focused, use the left and right arrow keys to switch examples.

<p align="center">
  <a href="assets/windows-shortcuts.png"><img src="assets/windows-shortcuts.png" width="800" alt="General settings opens the Shortcuts list with Split at playhead selected, a playhead between two illustrated clips and a Play button." /></a><br />
  <sub>Play the split example to see one clip separate at the playhead. Scroll down to check or change the key assigned to Split.</sub>
</p>

**Split a clip.** Select a clip and move the playhead inside it. Press **Ctrl+B** or **Ctrl+Shift+K** to make two editable clips. Press **Ctrl+Z** to undo. An existing custom shortcut takes priority, and rebinding Split replaces both defaults. Point to an enabled toolbar button to highlight it. Selected tools keep a cyan highlight when the pointer moves away.

**Generate captions locally.** Put a clip with dialogue on the timeline. In **Captions → Auto captions**, pick the source, spoken language and model, then choose **Generate captions**. Review the words and times before applying them. The bundled [Whisper Tiny English](studio/captions/Whisper-MIT.txt) runs offline.

**New in source, pending release.** In **Settings → General → Transcriber**, download **Large v3 Turbo (Q5)** for multilingual speech on a capable computer, or **Large v3** for the full model. The downloads are about 574 MB and 3.10 GB respectively. Both need additional memory and can be slow on CPU. CoreCut checks the download against the [pinned model manifest](models/manifest.toml). Selecting either Large model keeps it active even when the faster Parakeet aligner is installed. Use Parakeet for precise word cuts in supported languages.

[Android and web captions](mobile/README.md#caption-the-edited-audio) use a smaller multilingual model. Open **Captions → Auto captions** and choose **Whisper Base**. Pick the language or let the engine detect it. Check names, numbers and speaker changes against the audio.

<p align="center">
  <a href="mobile/assets/auto-captions.png"><img src="mobile/assets/auto-captions.png" width="270" alt="CoreCut caption engine and language choices on a phone" /></a>
  <a href="mobile/assets/whisper-review.png"><img src="mobile/assets/whisper-review.png" width="270" alt="Reviewing editable English captions from a synthetic narration" /></a><br />
  <sub>Choose an audio source and review the timed lines. The project changes only when you select Add captions.</sub>
</p>

### Start from a template

Windows 0.2.22 includes 600 editable templates. CoreCut Mobile 0.1.17 has 1,124 layouts, including 500 variations on 25 storyboards. Hover on a desktop card for a sample. On mobile, search for **Field notes** and use **Preview** to see the shot order before selecting media. The previews use bundled examples. Your own footage stays local.

<p align="center">
  <a href="assets/desktop-templates.png"><img src="assets/desktop-templates.png" width="800" alt="Windows Templates list with motion previews and 640 entries in the source build." /></a><br />
  <sub>Browse 600 templates and 40 looks on Windows.</sub>
</p>

Open **Templates** and choose a sequence, a **Look** or **Split screen · 4**. For the four-pane layout, pick one local photo or video for each slot. CoreCut creates a project with editable layers. Save a copy, then replace or trim one clip. The other panes keep their positions.

Windows includes 528 sequences, eight split screens and 24 color looks. The gallery also checks the current Windows user’s local CapCut Presets folder for readable text layouts. These appear as **CapCut · Text layout** entries with generic text. Restart CoreCut after saving a new layout. Check timing, scale and position before export. Encrypted projects, premium assets and the online catalog are outside this import.

### Set up the desktop editor

Open **Settings** on Home. Use **Draft** for folders, cache retention, autosave, size and frame rate. Use **Edit** for durations, snapping and timeline behavior. **Performance** covers playback resolution, proxies, hardware and audio devices. In **General**, use the section picker for appearance, language, shortcuts, transcription, speech, automation and version details.

Choose **Save** to keep pending defaults across tabs or **Cancel** to discard them. Controls marked as immediate take effect at once. Automation has separate Apply and Revert actions. Clearing the preview cache requires confirmation.

<p align="center">
  <a href="assets/windows-settings.png"><img src="assets/windows-settings.png" width="800" alt="Draft settings with folder pickers, preview retention options and Save and Cancel buttons." /></a><br />
  <sub>Choose a project folder and retention period, then save the new defaults.</sub>
</p>

Startup checks are on by default. A saved opt-out stays in effect. Choose **Later** to dismiss an offer for this session. **Check for updates** on Home or under **Settings → General → Version** runs a single check even when startup checks are off.

**Upgrading from 0.2.20 or earlier?** [Download Setup](#get-started-on-windows) manually. The previous updater requires a trusted signature.

**In standalone Windows 0.2.22**, when CoreCut offers a newer stable release, choose **Download** once. CoreCut checks the file size and SHA-256 against GitHub and selects the installer in Explorer. Save your work, close CoreCut and start Setup yourself. Windows may show **Unknown publisher**. The editor never runs an unsigned installer. See [updates and recovery](studio/UPDATES.md).

<p align="center">
  <a href="assets/windows-update.png"><img src="assets/windows-update.png" width="800" alt="Windows update notification with Later and Download above a sample project." /></a><br />
  <sub>Simulated next release in the 0.2.21 editor. Download checks the file and leaves your project open.</sub>
</p>

## Moving a desktop edit from CapCut

[Check motion, masks and transitions after import](docs/migration.md). Reimport into a fresh folder to compare the new import with an older conversion. Keep your previous edits until you have reviewed both versions.

Start with an editable copy on Windows. Keep your original drafts and media in place.

### First launch

On a fresh desktop installation, Home looks for local CapCut drafts. Choose **Skip** during the six-second countdown, or let CoreCut create editable copies in **CapCut imports** and add them to your Library. Choose **Stop** to finish the current project and keep completed copies. Select **View report** to see what was imported and which entries need review.

<p align="center">
  <a href="assets/windows-onboarding.png"><img src="assets/windows-onboarding.png" width="800" alt="Home showing the import progress for a sample local library and the Stop control." /></a><br />
  <sub>Home shows progress while CoreCut adds the imported projects to your Library.</sub>
</p>

CoreCut reads compatible preferences for hardware encoding and decoding, still duration, project frame rate, timecode display, installed languages and keyboard shortcuts from the current custom profile. Other settings retain their CoreCut defaults. This pass skips existing profiles and temporary portable copies. It examines up to 32,768 directory entries and 4,096 projects. Encrypted drafts, cloud-only projects and private account settings cannot be transferred. Keep your source media in place.

### Bring your keyboard shortcuts to Windows

In Windows 0.2.22, a fresh profile reads compatible shortcuts from the selected local CapCut custom profile on first launch. If you already use CoreCut or prefer a named profile, open **Settings → General → Shortcuts**. Choose **Current custom profile**, an individual custom slot, or one of the saved named profiles. Click **Preview shortcuts** to see which keys will change. Select **Save** to apply the highlighted rows or **Discard preview** to leave them alone.

CoreCut recognizes 31 commands, including Split, snap, magnetic timeline, linkage and frame jumps. It uses the first supported shortcut for each command. Existing custom keys and deliberately unbound actions stay put. Reserved keys, collisions, mouse gestures, key sequences and commands without a matching action are skipped. Editing or resetting a shortcut manually discards the preview. CapCut’s files stay unchanged.

<p align="center">
  <a href="assets/shortcut-import.png"><img src="assets/shortcut-import.png" width="800" alt="CoreCut Settings with three proposed changes highlighted under Shortcuts." /></a><br />
  <sub>The Windows Settings component previews three changes in a sample keyboard profile before saving.</sub>
</p>

### Import one project

1. Save your edit in CapCut and keep the original media available. In CoreCut, choose **Import latest draft** on Home to open a separate project from the newest compatible local draft. The importer checks up to 128 recent drafts within a combined 256 MiB JSON limit. If it skips a newer edit, a notification identifies the fallback and **Import report.txt** lists how many edits it skipped. Check the project name before editing. If it finds no compatible draft, it opens the folder picker.
2. For a different edit, choose **Import from CapCut** and select the folder containing `draft_content.json` or `draft_info.json`. To try this without personal footage, select [examples/migration/Harbor](examples/migration/Harbor). The four-second, 1280 × 720 timeline has an editable heading and a caption from second one through second three.
3. Check **Import report.txt** in the new project folder. Compare the timeline, sound and titles with the original before exporting. The import leaves the source folder alone and references local media in place.

To test the sample in PowerShell, open the repository folder and make sure the installed CoreCut.exe is on your path.

~~~powershell
CoreCut.exe --smoke-import .\examples\migration\Harbor "$env:TEMP\CoreCutProjects"
~~~

The command creates a new project folder with the four-second Harbor edit and an import report. An existing project of the same name stays in place.

### Review imported titles and effects

In **Windows 0.2.22**, choose **Import from CapCut** and open the [Lettering sample](examples/migration/Lettering). Select the three-second title and edit either word. The second word has a larger italic face and a different fill. The outlines and shadow stay editable.

<p align="center">
  <a href="assets/migration-lettering.png"><img src="assets/migration-lettering.png" width="800" alt="The earlier Summer nights import has a uniform white title. The updated import has a larger italic turquoise second word, two outlines and a violet shadow." /></a><br />
  <sub>CoreCut’s native text renderer draws the same draft with the previous and updated importers.</sub>
</p>

For your own edit, open **Import report.txt** beside the new project. The [review by time](docs/migration.md#find-a-missing-effect-or-sound) lists the timeline, track and position of clips that need attention. Check any silent sound slots before exporting. Reimporting creates a separate project and keeps your previous edit intact.

In Windows 0.2.22, scrub through a title inside a compound clip. Check its font, outline and first visible frame. A title with a bounce entrance uses editable whole-line motion. When both the foreground and background use the same transition at a cut, they change together. Compare a short export with the original, especially where a blur follows a moving subject.

<p align="center">
  <a href="assets/migration-party-rise.png"><img src="assets/migration-party-rise.png" width="800" alt="A blue title with a white outline above three groups of colorful balloons in the CoreCut renderer." /></a><br />
  <sub>Party Rise halfway through a cut. The separate title stays visible while the pictures change. This example uses the Windows source build.</sub>
</p>

### Check color after importing phone footage

In **Windows 0.2.22**, import into a new folder and pause on a frame with faces and bright details. Select the clip and compare **Source Grade** on and off. For compatible 1,000-nit HLG video in an SDR edit, **HLG to SDR match** lowers bright midtones on that clip. Move it toward zero to return to CoreCut’s standard conversion. Leave it at zero if you replace the shot with SDR media or switch the timeline to HDR.

<p align="center">
  <a href="assets/source-grade-before.png"><img src="assets/source-grade-before.png" width="400" alt="A camera and citrus fruit under bright light with CoreCut’s standard HLG conversion." /></a>
  <a href="assets/source-grade-after.png"><img src="assets/source-grade-after.png" width="400" alt="The same frame with darker midtones and stronger orange tones after enabling HLG to SDR match." /></a><br />
  <sub>One frame from a synthetic HLG clip, rendered in CoreCut with the standard conversion first and Source Grade second.</sub>
</p>

CoreCut also reads enabled hue, saturation and lightness adjustments for eight color ranges and RGB highlight offsets from log color wheels. The match is approximate. Review the import report and compare a short export with the original. Existing project folders stay unchanged.

For a [frame-by-frame comparison](docs/migration.md#compare-a-camera-shot), use **Full** preview quality. On phone footage with irregular timestamps, the Windows source build holds the current picture until the next one is due. This keeps a late camera frame from appearing early in preview.

### Organize and preview

In the **Windows source build**, open **Home → Projects**. Each square cover shows the project name with its folder size and running time underneath. Hover over a shortened name to see it in full. Select the magnifying glass to search by name or folder. Press **Esc** to clear the search. Use the menu beside it to switch between **Grid view** and **List view** or sort by **Recent** or **Name**.

<p align="center">
  <a href="assets/windows-projects.png"><img src="assets/windows-projects.png" width="800" alt="Projects in a wide Home window with twelve covers in the first row, two in the second and the search, view, Trash and Project sync controls." /></a><br />
  <sub>Select a cover to open the project. Hover to reveal its folder or remove its shortcut.</sub>
</p>

Right-click a project cover or a Library row, or focus it and press **Shift+F10**. Use the arrow keys to choose a command and **Enter** to run it. **Esc** closes the menu or cancels a prompt.

<p align="center">
  <a href="assets/windows-project-menu.png"><img src="assets/windows-project-menu.png" width="275" alt="Right-clicking Harbor shows Upload, Rename, Duplicate and Delete." /></a>
  <a href="assets/windows-project-rename.png"><img src="assets/windows-project-rename.png" width="284" alt="Rename dialog with the new project name being typed." /></a>
  <a href="assets/windows-project-trash.png"><img src="assets/windows-project-trash.png" width="284" alt="Move to Trash asks for confirmation and explains the 30-day shortcut recovery period." /></a><br />
  <sub>Right-click the sample project to manage its saved edit. The prompts let you confirm or cancel a change.</sub>
</p>

- **Upload** opens **Share &amp; sync** on **Send** with the selected saved project. Review the name and local network, then choose **Start sharing** to create a private invite for the saved edit and its linked media. Only give that invite to a trusted recipient. **Project sync** also lets you receive an edit.
- **Rename** (**F2**) changes the saved display name. Folder paths and media links stay the same.
- **Duplicate** creates an independently editable copy in a new folder beside the original. The copy links to the original media. Keep those files in place.
- **Delete** (**D**) asks before moving the shortcut to **Trash**. Choose **OK** to confirm, or **Cancel** to keep it. Open **Trash** and select the shortcut to restore it within 30 days. Later, use **Open project** to add the folder again. The original project and media remain on disk. Shortcuts removed with older versions have no expiry date.

Choose **Library → Add project folder** to index a CoreCut project or a folder of projects without copying media. This checks one level and keeps existing shortcuts. Use **Library** for search, recent or name order, and grid or list views. The list shows project paths. Removing a shortcut leaves the project files on disk. Open **Removed** and choose the row to restore it. The Library holds up to 8,192 entries. If the Library is full, remove a shortcut before restoring another project.

New desktop projects and timeline tabs begin with one lane. Place a video and a sound at the same time to put the sound below the picture. Overlapping clips create lanes as needed.

[See the player and track controls](docs/player.md) for stereo peaks, right-click actions and [how a layered timeline opens](docs/player.md#move-around-a-layered-cut).

In the **Windows source build**, type a title on two lines and zoom in. The [timeline shows the words](docs/player.md#read-titles-on-the-timeline) on one line, even when an imported clip has no name. The preview and export keep the line breaks.

<p align="center">
  <a href="docs/assets/timeline-text.png"><img src="docs/assets/timeline-text.png" width="800" alt="The Harbor timeline shows At the harbor on the upper title track and Sunday walk on the second track." /></a><br />
  <sub>Scroll past the start of a title. Its words stay beside the track controls while there is room to read them.</sub>
</p>

[Watch the title stay in view while you zoom and scroll](docs/assets/timeline-zoom.gif) · 7 seconds, 2.7 MiB

### Edit from the timeline toolbar

In the Windows source build, the first timeline opens in a tab above the toolbar. Double-click its name to rename it or choose **+** beside it to add another timeline. The toolbar and ruler stay in place as you switch tabs.

Select a video and move the playhead inside it. The left group puts Split, Delete left, Delete right and Delete beside Freeze, Reverse, Mirror, Rotate and Crop. Use the arrow beside the pointer to change tools, add a track or find Merge. On narrow panes, **More** holds commands that no longer fit.

<p align="center">
  <a href="assets/timeline-tools.png"><img src="assets/timeline-tools.png" width="1000" alt="Timeline 01 and the add button above the toolbar, with two titles, two overlays, the taller main picture and two compact audio tracks." /></a><br />
  <sub>The brighter row marks the main picture in dark mode. Select an overlay to edit it or use the slider on the right to zoom.</sub>
</p>

Use the padlock to protect a track from edits, the eye to hide picture and the speaker to mute sound.

**Adjust one track at a time.** Drag the bottom edge of its header to give a waveform or thumbnail more room. Double-click the edge to reset that track, or right-click its header and choose **Auto**. Manual sizes apply for the current session.

In Windows 0.2.22, **Auto** keeps the main picture at 78 logical pixels, overlays at 54, audio at 52 and text at 26. This leaves more room for sound tracks while keeping the main picture strip the same height. Track sizing leaves your edit and export dimensions unchanged.

Choose **Full**, **Half** or **Quarter** in the player to adjust preview resolution. Narrow panes show **100%**, **50%** and **25%** in the header. Use **Tab** to focus the menu, **Space** to open it, the arrow keys to move, and **Enter** to select. Press **Esc** to cancel. This setting leaves export dimensions unchanged.

<p align="center">
  <a href="assets/windows-quality.png"><img src="assets/windows-quality.png" width="800" alt="The Windows player quality menu beside the project settings." /></a><br />
  <sub>Set playback to Half for a lighter preview. The export resolution stays the same.</sub>
</p>

Use the diagonal arrow in the player header to open a separate window with the same frame as the main player. On Windows, CoreCut briefly retries placement on another display while the new window opens. If both windows appear on one screen, drag the player by its title bar. Moving it yourself stops automatic placement. Double-click the picture or press **F11** for full screen, press **Space** to play or pause, and press **Esc** to return to a window. If a disconnected monitor leaves the title bar out of reach, CoreCut checks the remaining displays every two seconds and moves the player back into view.

### What carries over

| Library | Supported draft content | What to review |
| --- | --- | --- |
| Nested edits | Expand supported child sequences into editable lanes, including repeated uses, trims and playback rates | Review compound transforms, ordering and effects at cut points. |
| Audio | Linked local files, volume, mute and referenced fades. CoreCut checks supported local video files for sound if the draft omits the audio flag. | Cloud-only media and missing files need a replacement. |
| Text and captions | Editable text, subtitle lanes, basic type styles and positions | Install matching fonts and review multi-style runs, animation and timing. |
| Stickers | Local PNG, JPEG and WebP images | Animated or packaged stickers need a substitute. |
| Effects and filters | Same-kind preset matches from the installed CoreCut library | These use local defaults. Compare the look with the original. |
| Transitions | Local preset matches on contiguous cuts and supported transition items | Check the incoming edge and duration. |
| Adjustments | Common normalized color, exposure, sharpness, fade and vignette controls | Values are approximate. |
| Templates | Replaceable media slots and compatible local title layouts | Review the generic text and its placement, then use **Save as template** to reuse the result. |

CoreCut 0.2.20 for Windows recognizes additional numeric mask keyframes for width, height, corner rounding, rotation, feather and opacity in readable local drafts. After import, scrub through a moving mask at the start, middle and end. Check its edges in a short export. Unknown properties and approximate mask geometry appear in the import report.

When a cached file is missing, CoreCut looks for its generated filename in the draft’s material folders. If several copies disagree, the file stays offline for you to relink. Move media out of linked or cloud-only folders if it will not load. Compare every privacy mask and blur against the intended result before sharing a video.

CoreCut reads editable draft JSON files up to 128 MiB each (256 MiB combined) and accepts canvas sides up to 8,192 pixels. Keep the destination outside the source folder. It cannot import encrypted drafts, download a subscription catalog or guarantee a frame-for-frame match. Masks, advanced keyframes and vendor-specific packages can need manual work. For a protected draft, export your own video and subtitles in the original editor, then import the video and subtitle file separately. The picture and sound in that video remain combined. Only use media you have permission to edit.

### Review an export

Choose **Export** to review the output name, folder, frame rate and encoding. Check the file size estimate and duration. While rendering, you can follow progress or cancel the job. If the encoder fails, copy its diagnostic, adjust the destination or settings, then retry.

<p align="center">
  <a href="assets/windows-export.png"><img src="assets/windows-export.png" width="800" alt="Windows Export with a sunset preview, filename, output folder and video settings." /></a><br />
  <sub>Review the proposed filename, resolution and frame rate before starting the export.</sub>
</p>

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

### Try the new library from source

[Run the web editor locally](mobile/README.md#run-locally). Open the sample and choose **Audio → Music** in the wide editor or **Audio → Browse sounds → Library** in the compact editor. Search for **Pocket Sun**, press the play icon to hear the 96 BPM loop and choose **+** or **Add**. Each of the 1,472 synthesized effects and 192 instrumental loops is available under [CC0](studio/AUDIO-LICENSE.md).

<p align="center">
  <a href="mobile/assets/sound-library-wide.png"><img src="mobile/assets/sound-library-wide.png" width="800" alt="Bossa selected under Music with Lemon Press next to the Golden hour sample." /></a><br />
  <sub>Select Bossa and preview Lemon Press at 108 BPM. Use the heart to keep it in Favorites.</sub>
</p>

The [Studio generators](studio/README.md) now build 70 transitions, 70 video effects and 1,817 stereo sounds, including the 153 older clips under their original terms. You can also [export only the new WAVs](studio/README.md#rebuild). The [template gallery](mobile/README.md#try-a-weekly-recap) adds 64 editable sequences and 16 color looks on both platforms. These additions are in the source preview. The links to published installers and APKs above still describe their respective releases.

## Continue editing on another computer

Open CoreCut 0.2.22 on both computers and connect them to the same trusted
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

## Interface fonts

The desktop, mobile and web editor interfaces try CapCut Sans Text when it is already installed. The bundled offline fallback is [Inter](THIRD_PARTY_NOTICES.md), with additional fonts for language coverage. The public website keeps its own typography. Existing projects keep their selected title fonts.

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
studio library and copies the runtime DLLs, the 77.7 MB Whisper Tiny English
model and its MIT license. The packager checks both caption files against
their expected SHA-256 values. Each run needs a fresh output path.

```powershell
$out = Join-Path $env:LOCALAPPDATA ("CoreCut-" + [guid]::NewGuid())
& $python -B studio/package_windows.py --engine "$target/debug/corecut.exe" --onnx $env:ORT_LIB_LOCATION --ffmpeg $env:FFMPEG_DIR --output $out
if ($LASTEXITCODE) { throw 'Packaging failed' }
& "$out/CoreCut.exe"
```

Keep the `portable` directory beside the executable. It can contain personal
settings and recent projects after launch. Keep that folder out of pull requests.

For the optimized Windows build, run `cargo build --locked --profile app -p corecut --bin corecut`
in `src` and use `$target/app/corecut.exe` in the packaging command. The 0.2.22
build sets `CARGO_PROFILE_APP_LTO=off` and uses Rust’s `--remap-path-prefix`
to keep local paths out of the executable. The static speech library targets
AVX2 on the release machine. Supply `--licenses` with a directory
of reviewed `.txt` notices including `README.txt` for the exact libraries you
ship. Follow the [installer build and verification steps](studio/windows/README.md)
before distributing a package.

### Microsoft Store edition

Developers can [build and check a private MSIX](studio/windows/STORE.md) on
Windows x64. The Store edition keeps a separate profile and directs updates to
Microsoft Store → Library. The current GitHub download still uses manual setup.
Use the [public Store listing](https://apps.microsoft.com/detail/9npntb7nlzzc) to install the certified edition.
See the [Windows privacy policy](studio/windows/PRIVACY.md) for local storage,
voice samples, optional downloads and how to stop sharing a project.

<p align="center">
  <a href="assets/store-updates.png"><img src="assets/store-updates.png" width="800" alt="CoreCut Version panel directing Store users to Microsoft Store Library"></a><br>
  <em>In the Store edition, open Settings → General → Version to see which app manages updates.</em>
</p>

### Check performance on long edits

In Windows 0.2.22, playback looks up clips on long tracks
using a time index. Seeking still respects gaps, clip boundaries and the
order of pasted clips. An edit invalidates the index. No project conversion
is needed.

After setting up the [Windows build](#build-on-windows), run these checks
from `src`. Each command should report one passing test.

```sh
cargo test --locked -p corecut-core --lib indexed_tracks_keep_paste_order_gaps_and_exact_cut_boundaries
cargo test --locked -p corecut-core --lib edits_invalidate_the_index_even_when_clip_and_track_slots_are_reused
```

For the browser and Android changes, see [large libraries, captions and photo exports](mobile/README.md#large-libraries-captions-and-photo-exports).

### Check audio export

To verify mixing a clip with thousands of volume keyframes, set up the
[build dependencies](#build-on-windows) and run this command from `src`.

```sh
cargo test --locked -p corecut-media --lib dense_volume_keys_mix_like_the_same_ramp_with_two_keys
```

Expect `1 passed`. The test mixes a tone twice, once with just the two
endpoints and once with 2,049 volume keys. Each pair of output samples
must agree within one step of 16-bit audio.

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
  <a href="assets/windows-library.png"><img src="assets/windows-library.png" width="800" alt="CoreCut Library lists a local project and its folder under the search and sorting controls." /></a><br />
  <sub>On Windows, open Library to find a saved project by name and check its folder before reopening it.</sub>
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

### Check a shared project

Save an edit on the sender while the other computer follows. Check the new revision on the receiver. A missing local file can be requested again, and conflicting local edits are preserved. If a replacement kept the same size and timestamp, leave sharing active while CoreCut checks the files in 16 MiB chunks. Large sessions can take several passes to find a change. See [Share & Sync](src/crates/corecut-sync/README.md) for recovery steps.

### Preview the website

The [download site](website) is plain HTML, CSS and JavaScript. To try the
homepage animations locally, use Python 3.11 or later from the repository
root. Choose a fresh preview directory. The second command mounts a copy of
the web editor at `/touch/` so the Golden hour sample can use its renderer.

```sh
python -I -B scripts/build_website.py ../corecut-site-preview
python -I -B -c "from shutil import copytree; copytree('mobile/www', '../corecut-site-preview/touch')"
python -I -B -m http.server 8080 --bind 127.0.0.1 --directory ../corecut-site-preview
```

Open [the preview](http://127.0.0.1:8080/) and choose **Try the timeline**.
City Sessions loops silently through six [sample stills](mobile/README.md)
in 24 seconds. The taxi appears at 00:05. Drag the playhead or use the arrow
keys to inspect a cut. Change Exposure, Contrast or Saturation and choose
Reset to return to neutral. **Open editor** starts a real edit.

Scroll to the feature cards to watch words light up, a waveform clear and
the color divider travel across the wave. Watch the phone timeline reach
the two-second cut. Choose a preset in **Style a clip** to see it on the
four-second Golden hour loop. In **What will you make?**, each tutorial
image moves while the link stays in place.

The previews run only while visible. Select **Reduce motion** below City
Sessions for still previews. The page also respects the system's reduced
motion setting and data saver when the browser reports it.

Choose **Copy demo link** to send someone the same shot and adjustments.
For example, [open the rainy street at 00:20](https://corecut.org/#look=200,4,18,14,23).
If the browser blocks clipboard access, copy the selected link by hand.
Only the sample time and four color values go into the link.

<p align="center">
  <a href="assets/website-home.png"><img src="assets/website-home.png" width="1000" alt="The City Sessions preview shows six shots, a timeline and color sliders on the CoreCut homepage." /></a><br />
  <sub>Choose a shot and adjust the colors. Copy demo link keeps this frame and its adjustments together.</sub>
</p>

<p align="center">
  <a href="assets/website-phone.png"><img src="assets/website-phone.png" width="280" alt="The phone layout shows the City Sessions timeline with clip navigation and color sliders." /></a>
  <a href="assets/website-404.png"><img src="assets/website-404.png" width="280" alt="CoreCut recovery page with shortcuts to the editor, release files and page index." /></a><br />
  <sub>Use Previous clip and Next clip on a phone. The separate 404 page offers three ways back from a missing link.</sub>
</p>

<p align="center">
  <a href="assets/website-motion.png"><img src="assets/website-motion.png" width="800" alt="The editing cards show a timeline cut, highlighted words, a voice waveform, a color comparison and a vertical crop guide." /></a><br />
  <sub>Scroll to the five feature cards to watch each edit. Select a card to open its guide.</sub>
</p>

In the local preview, follow **Gilbert John Maskarino** below the download buttons
or on a blog post to open the maintainer profile. The page links to the project’s
history, contributors and source notices. It works with JavaScript disabled.

<p align="center">
  <a href="assets/website-credits.png"><img src="assets/website-credits.png" width="800" alt="CoreCut credits with Gilbert John Maskarino’s maintainer profile, GitHub links and the original editor attribution." /></a><br />
  <sub>Open the maintainer profile to find commits, other contributors and the license.</sub>
</p>

On the [blog](https://corecut.org/blog/), pick a thumbnail to read the release
notes or editing guide with a full-size cover. After adding a post, register
its images in [blog-images.txt](scripts/resources/blog-images.txt), rebuild
the pages and run `python -I -B scripts/test_blog_images.py`.

<p align="center">
  <a href="assets/website-blog.png"><img src="assets/website-blog.png" width="800" alt="The CoreCut blog links to Gilbert John Maskarino above the illustrated editing articles." /></a><br />
  <sub>Choose a thumbnail or its headline to open the article.</sub>
</p>

Open **Tour the Windows editor** below the feature examples. Choose **Timeline**,
**Effects** or **Color** to zoom in on the editor. **Download CoreCut** shows
the Windows installer, portable ZIP, Android APK and the web package for macOS
and Linux. Choose **Installation** to see the requirements for your device.
The site uses local copies of [Hanken Grotesk](website/assets/LICENSE-HankenGrotesk.txt)
and [Instrument Serif](website/assets/LICENSE-InstrumentSerif.txt).

The offline check compares the download targets with the release tags in
this README. [Check the public files separately](CONTRIBUTING.md#update-the-download-page)
when changing a release. Stop the server with **Ctrl+C**.
The interactive style preview uses the separately hosted [web editor](https://corecut.org/touch/).
The footer links to its [Mobile 0.1.17 source archive](https://corecut.org/touch-source-0.1.17.zip).

### Browse the guides and test a video tool

From the [local preview](http://127.0.0.1:8080/), open **All resources** for
the [HTML directory](website/sitemap/index.html), then choose **Video aspect
ratio calculator**. Enter 1920 × 1080 and a target width of 1280. The
result should be 16:9 and 1280 × 720 pixels. The [comparison guide](website/capcut-alternative/index.html)
also explains how to try the Harbor sample before moving a real project.

<p align="center">
  <a href="assets/website-tools.png"><img src="assets/website-tools.png" width="800" alt="The CoreCut ratio calculator shows a 1280 by 720 output for a 1920 by 1080 source." /></a><br />
  <sub>Change the target width to recalculate the matching height locally.</sub>
</p>

The [XML sitemap](website/sitemap.xml) and the HTML directory are generated
from the same catalog. See [maintaining resource pages](CONTRIBUTING.md#maintain-the-resource-pages)
for the rebuild and verification commands. The website source is separate
from the hosted app and desktop downloads.

## API schema

The [API contract](src/crates/corecut-api/src/contract.rs) describes requests,
responses, events and errors. The [CLI](src/crates/corecut-cli) can process
JSON-RPC on standard input. See the [automation examples](src/README.md#driving-corecut-without-the-window).

## Maintainer

**[Gilbert John Maskarino](https://github.com/GilboyJohn)** maintains CoreCut.
See the [project credits](NOTICE.md) for the original authors and licensing history.

Open **Settings → General → About** in the Windows source build or
**Me → Settings → Credits and licenses** in [CoreCut Mobile](mobile/README.md)
to see the maintainer and the upstream notices. Earlier builds may use the
older **Open source software** label.

<p align="center">
  <a href="assets/about-maintainer.png"><img src="assets/about-maintainer.png" width="580" alt="Windows About panel showing Gilbert John Maskarino as CoreCut maintainer above the AGPL license and upstream credit." /></a><br />
  <sub>The About panel separates the maintainer’s name from the original copyright. Component preview with sample system details.</sub>
</p>

## License

CoreCut is free software under the [GNU Affero General Public License, version
3 or later](LICENSE), without warranty. See [source and attribution](NOTICE.md)
and [third-party notices](THIRD_PARTY_NOTICES.md) for copyright, changes and
component licenses. The example footage uses a [photograph by Sou Jest](https://unsplash.com/photos/2v921tlqdXE).
