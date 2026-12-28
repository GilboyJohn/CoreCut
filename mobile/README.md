<p align="center"><img src="www/icon.png" alt="CoreCut" width="84" /></p>

<h1 align="center">CoreCut Touch</h1>

<p align="center"><strong>Cut a short video on your phone and keep the draft on your device.</strong></p>
<p align="center"><a href="https://gilboyjohn.github.io/CoreCut/">Open the editor</a> · <a href="https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.3">Android and offline downloads</a> · <a href="#run-locally">Run locally</a> · <a href="../CONTRIBUTING.md">Contribute</a></p>

<p align="center">
  <a href="../assets/touch-home.png"><img src="../assets/touch-home.png" width="300" alt="CoreCut home with Import from CapCut, New project, quick tools and a saved Golden hour draft." /></a>
  <a href="../assets/touch-editor.png"><img src="../assets/touch-editor.png" width="300" alt="Golden hour portrait with a playhead, editable text layer and horizontal editing toolbar." /></a><br />
  <sub>Open the built-in sample and press Play. The title stays on the portrait as the camera moves closer.</sub>
</p>

## Move a CapCut edit into Touch

**Try Bay walk.** Save the [example draft](examples/bay-walk.json) and [sample photo](www/sample.jpg) to your device. Keep the photo named <code>sample.jpg</code>. Following the steps below creates a four-second portrait project with two clips and one editable title.

1. Wait for Home to load the project list and enable import. Choose **Import from CapCut → Choose draft JSON** and select a readable local draft under 12 MB, such as <code>draft_content.json</code>.
2. Check the clip count, duration, format and warnings. Choose **Link media and import** and select the original files listed, all at once. Repeated clips need just one copy of a file. If two different sources share a filename, Touch stops before linking them. Give the media unique names and relink them in a copy of the source project, or use an exported video.
3. Reopen the new project from Home. Check the timing, sound and framing. Never rely on a source mask or privacy blur surviving conversion. Keep the original draft.

Touch reads one continuous main track of up to 32 photos or video cuts, constant speeds from 0.25× to 4×, basic transforms, clip levels and up to 1,000 plain text or caption items. Additional audio and overlay tracks, compound edits, advanced text styles, masks, effects, keyframes and speed curves are unsupported. Position and scale are approximate. For encrypted drafts, gaps or complex edits, choose **Use exported video**. That route gives you a flat clip. Import subtitles separately under **Captions**.

<p align="center">
  <a href="assets/review.png"><img src="assets/review.png" width="295" alt="Review import shows two clips, a title, warnings and the original filename for the Bay walk example." /></a>
  <a href="assets/duplicate-source.png"><img src="assets/duplicate-source.png" width="295" alt="A filename conflict stops the import and offers another draft or an exported video." /></a>
  <a href="assets/effects.png"><img src="assets/effects.png" width="295" alt="The Effects sheet shows Vignette selected with a 50 percent intensity setting." /></a><br />
  <sub>Review a sample edit, see how to resolve a filename conflict, or adjust an effect after importing.</sub>
</p>

Use **Keyframe** for linear, smooth or eased pan and zoom. Splitting an animated clip preserves its position at the cut. **Transitions** controls the entrance duration. **Effects** adds an adjustable vignette, color wash, matte or letterbox. Text controls include horizontal placement and fading. System reduced motion turns off interface animation separately from the animations in your video.

## Install the preview

| Device | How to start |
| --- | --- |
| iPhone and iPad | Open [CoreCut Touch](https://gilboyjohn.github.io/CoreCut/) in Safari, tap Share and choose **Add to Home Screen**. Enable **Open as Web App** if offered. |
| Mac | Open the same link. In a supported Safari version use **File → Add to Dock**, or install from Chrome. |
| Linux | Open the same link in a current browser. Chrome and Chromium can install it through their app menu on supported distributions. |
| Android | Install from Chrome, or get the [signed Android preview](https://github.com/GilboyJohn/CoreCut/releases/download/touch-v0.1.3/CoreCut-Touch-0.1.3-Android.apk) for Android 10 or later. Use an up-to-date Android System WebView. |
| Windows | Open the web editor or build the [Rust desktop editor](../README.md#build-on-windows). |

Install before importing important footage. Browsers, installed web apps and the Android package can use separate storage. The Android app uses the system file picker and has no Internet permission. Use **Save to device** to write a completed file into **Downloads → CoreCut**. No app store account is needed.

### Update Touch

The hosted editor works offline after its first successful download. **Coming from 0.1.1 or earlier?** Open CoreCut online, allow the update to download, then close all its windows and reopen it once. The prompt is available from 0.1.2 onward.

When you return to the editor or reconnect, CoreCut checks for a new release. It waits for the complete download, a saved draft and an idle editor before showing the prompt. Finish playback or export and close any open tool first.

- **Update now** reloads the editor. Close other CoreCut windows if prompted, then try again. CoreCut reopens your saved project when session storage is available. Undo history resets on reload.
- **Later** or Escape lets you keep editing. To bring the prompt back, return to Projects and choose **Settings → Check for updates**. The browser can also apply a waiting release after all CoreCut windows close.
- **Offline web ZIP** users can replace the served files and keep the same browser, host and port to retain their drafts.
- **Android APK** users can open **Settings → View Touch releases on GitHub** to check releases outside the app. Download a newer APK signed with the same certificate and install it over your existing copy. Uninstalling first can erase drafts.

<p align="center">
  <a href="assets/update.png"><img src="assets/update.png" width="260" alt="CoreCut update ready dialog over the Golden hour project with Later and Update now buttons." /></a>
  <a href="assets/updates-settings.png"><img src="assets/updates-settings.png" width="260" alt="Web Settings with Check for updates above preview quality." /></a>
  <a href="assets/android-settings.png"><img src="assets/android-settings.png" width="260" alt="Bundled Android Settings page showing the manual Touch releases link." /></a><br />
  <sub>Choose when to reload, check again in web Settings or open GitHub from the Android edition. Captured with the built-in sample and local browser tests.</sub>
</p>

**Recovering after an interruption.** If Android stops the separate renderer, choose **Open projects**, reopen the most recent saved draft and start the export again. Unsaved work can be lost. On a resource-constrained Android 15 emulator with 16 KB pages and System WebView 124, native WebView crashes closed the app at startup and during an export. Relaunching restored access to the saved drafts. If this keeps happening, update Android System WebView or try the browser edition with a copy of your original media.

## Try a four-second edit

1. Choose **Try a sample**, then press Play and pause near the middle.
2. Choose **Edit → Split**. The original four-second clip becomes two clips. Move the playhead onto the second clip and choose **Filters → Vivid**.
3. Choose **Transitions → Wipe → Apply**. Use **Text** to change the title, or import a timed SRT file from **Captions**. Swipe the bottom toolbar to reveal more tools.
4. Choose **Export**. Select a resolution and frame rate, then start the export. Leave the app visible until the file is ready. **Save to device** writes a new file. Closing the export cancels the recording.

<p align="center">
  <a href="../assets/touch-landscape.png"><img src="../assets/touch-landscape.png" alt="The landscape editor shows the portrait preview beside a timeline split into two clips." width="800" /></a><br />
  <sub>Turn the phone sideways after splitting a clip to see the two segments next to the preview.</sub>
</p>

### Export a silent slideshow

Open **Try a sample** without adding sound. On Android with a supported VP8 encoder, choose **Export → 480 → 30 → Export WebM**. Keep the app visible. CoreCut renders every frame on the project timeline, even when the device needs more time than playback. Choose **Save to device** when the file is ready.

<p align="center">
  <a href="assets/export.png"><img src="assets/export.png" alt="Export settings showing 480 resolution and 30 frames per second for a WebM slideshow." width="300" /></a><br />
  <sub>Select 30 fps to render 120 frames for the four-second sample.</sub>
</p>

To check the saved file with FFmpeg, rename it to <code>slideshow.webm</code> and run the command below. The four-second sample on the Android 15 emulator decoded as 120 distinct frames at 480 × 854.

~~~sh
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=nb_read_frames:format=duration -of default=nw=1 slideshow.webm
~~~

~~~text
nb_read_frames=120
duration=4.000000
~~~

## Editing and performance

- **New project** accepts a selection of supported videos or pictures. Use the plus button to append more, up to 32 clips. Select a clip to trim, reorder, duplicate or remove it. Still images start at three seconds.
- Use **Transform** to fit or fill, mirror, rotate, scale and position. Set a different end position or scale with **Keyframe**. The editor interpolates between the two values.
- Add text, emoji stickers, a timed image overlay, and one audio bed with a loop switch. Clip and audio bed levels are independent. The editor accepts SRT subtitles up to 1 MB and 1,000 cues.
- **Settings → Preview quality** offers Auto, Economy, Balanced and Sharp. Auto uses processor count, memory and data-saver hints when available. Economy targets 360p at 15 fps for editing. Export resolution is separate.
- Silent WebM photo projects use frame-by-frame export on supported VP8 devices, with a 96 MB encoded video limit. Choose a lower resolution or shorten the edit if you hit the limit. Browser exports prefer MP4 when available. Video clips, soundtracks, MP4 and devices without a compatible encoder use real-time recording, which can drop frames. Check your video before sharing. If video recording is unavailable, save a PNG frame. Browser support for blur varies.

## Scope and privacy

See the [privacy policy](PRIVACY.md) before importing sensitive footage.

This is a separate web and Android editor. Drafts use IndexedDB and contain copies of your selected files. Project drafts do not interchange with the Rust desktop editor. There is no cloud account, automatic speech recognition, AI generation, motion tracking, background removal, shared stock catalog or team sync in this preview. Storage quotas, private browsing and device pressure can prevent saving. Some WebKit stores require a fallback limited to 96 MB of newly imported media per save. If saving fails, export before leaving.

Use the menu beside a project to remove it. Clearing app or site data can erase every draft. Keep your originals. The web app requests its files from GitHub Pages and processes media on the device. Your browser or OS handles file sharing only when you choose a destination. Avoid putting personal footage in bug reports.

## Run locally

Use Python 3.11 or later, from the repository root.

```sh
python -I -B mobile/version.py --check
python -I -B -m http.server 49627 --directory mobile/www --bind 127.0.0.1
```

Open [the local editor](http://127.0.0.1:49627/) in a current browser. Use HTTPS for any non-loopback host. For the offline ZIP, extract it and serve the enclosed `www` directory in the same way.

### Tests and Android builds

With Playwright Core available and the CHROME environment variable set to your browser executable, run the update test from the repository root. It serves the app on a temporary loopback port, stages successive revisions and checks the prompt, other windows, draft recovery, offline reload and rejection of mismatched assets.

~~~sh
node mobile/tests/updates.cjs
# With the local editor running on port 49627
node mobile/tests/migration.cjs
~~~

Run `node --test mobile/tests/*.test.mjs` on Node 24. The [browser test](tests/browser.cjs) uses Playwright Core with `CHROME` set to your Chrome executable. Start the local editor above. Pass an empty private test directory containing a two-second H.264/AAC `clip.mp4` and a three-second `tone.wav` to `node mobile/tests/browser.cjs <directory>`. The test writes screenshots and a render there. Use synthetic media. Run `python mobile/version.py` after changing the web app to update the offline revision.

Build an unsigned Android package from a JDK 21 and an Android SDK with platform `android-37.0` and build tools `36.0.0`. The script verifies every asset in the package. Keep output files and signing materials outside this checkout.

```sh
python -I -B mobile/android/build.py --sdk /path/to/sdk --jdk /path/to/jdk --out /path/to/new/Touch.apk
```

For a signed build, provide `--key /private/path/keystore.p12` with a `touch` alias and supply `CORECUT_STORE_PASS` through a private environment. You need your own application ID and signing identity to distribute a fork. Do not commit credentials.

## Help, attribution and licensing

Use [issues](https://github.com/GilboyJohn/CoreCut/issues/new/choose) for repeatable bugs and [private security reporting](../SECURITY.md) for vulnerabilities. Follow the [contributing guide](../CONTRIBUTING.md). The editor is [AGPL-3.0-or-later](../LICENSE). The sample uses the desktop editor’s [photograph by Sou Jest](https://unsplash.com/photos/2v921tlqdXE) under the Unsplash License. See the [project credits](../NOTICE.md) and [component notices](../THIRD_PARTY_NOTICES.md).
