# CoreCut changes

## Windows 0.2.22

- Choosing an export folder in Export or Settings runs the Windows dialog and folder lookup off the editor thread. A late reply cannot replace a newer project’s destination. [#53](https://github.com/GilboyJohn/CoreCut/issues/53)
- Track deletion shows separate, readable Delete and Cancel buttons, even when the dialog opens after the editor starts. [#54](https://github.com/GilboyJohn/CoreCut/issues/54)
- Importing a CapCut draft that uses the same file for picture and original sound keeps the video dimensions and independent audio cuts. Reimport the original draft into a new project to recover a previously missing picture. [#55](https://github.com/GilboyJohn/CoreCut/issues/55)
- Microsoft Store handles its own updates. The separate GitHub installer and portable editor are unsigned and require manual installation.

## Windows 0.2.21

- Home and Settings can check for updates. Choose Download on a newer release to check the installer against GitHub and reveal it in Explorer. This version is unsigned and requires manual installation.
- Manage project covers, duplicate and rename projects, prepare a local transfer or restore a removed shortcut in Trash. Media stays in place.

- Setup detects a recognized older version, replaces it at the same path and keeps a backup. You can also keep both versions.
- A fresh profile can import compatible keyboard shortcuts from a local CapCut profile. Use Settings → General → Shortcuts to preview changes and protect existing custom keys.
- Software preview skips unnecessary blending on aligned opaque pictures and empty rows. Preparing upcoming frames now looks up the video sources without calculating their effects and placement in advance.

## CoreCut Mobile 0.1.18 preview candidate and Windows source

- Transcribe an edit with Whisper Base in a supported browser or Android WebView. Choose a language or use automatic detection. Review and correct the timing before adding captions. The web editor retrieves the model on first use. Android includes it.
- Windows source builds offer Large v3 Turbo (Q5) and Large v3 as optional downloads. Selecting one keeps that model active even when Parakeet is present.
- Keep the wide timeline toolbar centered on a single row, including when scaling the display. Switching to a narrow window restores the compact tools.
- Reduce work when seeking through long tracks, searching large libraries, rendering photo sequences and saving Android exports. Web updates reuse unchanged offline packs after verifying their contents.

## CoreCut Mobile 0.1.17 preview and Windows source

- Choose from 160 more editable two-line titles in ten collections. Each design has its own primary typeface from the [offline font pack](mobile/www/title-fonts.txt).
- Preview 160 new four-bar music loops and 192 new effects. The [CC0 library](studio/AUDIO-LICENSE.md) now includes 192 loops and 1,472 effects. The 153 older Windows clips keep their original terms.
- Use floating toolbars and menus with clearer focus feedback. The glass treatment stays off the video. Reduced motion keeps the controls still.
- Windows 0.2.20 is unchanged. These additions are available in the Windows source build.

## [CoreCut Mobile 0.1.16 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.16)

- Loading a library keeps existing results visible. Slow first loads reserve space for project cards, sound rows and media previews. Reduced motion keeps the placeholders still.
- Look for the rounded C and cyan play symbol on the site, in the editor and on the launcher. Existing drafts use the same storage and Android identity.
- Trim or split at the playhead, snap to cuts and captions, and keep the playhead centered while scrubbing. The wide editor keeps corner handles in view when a shot extends past the canvas.
- Mirror a shot, insert a freeze frame, reverse a short video with sound or extract its audio. Check device and duration limits in the [timeline guide](mobile/README.md#timeline-controls).
- Open **Shortcuts** for four offline demonstrations. Reduced motion starts on a still image.
- Generate English captions on compatible devices with the included offline model. Review the words and timing before export. The speech engine adds about 43 MiB.
- The Android app and offline ZIP include the new layouts and original materials from the web release below.

## Web editor · Collections 1

- Append any of 24 additional storyboards, preview the shots or supply your own media. Share selected files and styles between local projects.
- Start a four-second scene in Elements, preview original sounds in Audio and add editable type or a local brand kit.
- Use the wide browser panels to search and preview effects, transitions and filters. Split or merge captions, review transcript changes and export text, SRT or VTT.
- Browser controls use a locally available interface typeface with an offline Inter fallback. Saved titles keep their own fonts.

## [CoreCut Mobile 0.1.15 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.15)

- On a large screen with a mouse, browse recent projects, reorder imports, zoom the timeline and preview looks with a pointer or keyboard. Smaller screens and the Android app keep the compact layout.
- Search captions and cut a caption’s footage with confirmation and Undo. Import plain timing and text from SRT, VTT, ASS, SSA or LRC on the wide editor.
- Preview 1,280 synthesized effects and 32 original loops before replacing a soundtrack. [CC0](studio/AUDIO-LICENSE.md) applies to the new sounds only.
- Try 64 new sequences, 16 more color looks, 12 additional effects and 12 clip entrances. Mobile now has 1,100 templates.
- Find Gilbert John Maskarino in **Me → Settings → Credits and licenses**, with the original attribution and license details.

## Windows source changes

- The first timeline now has its own tab above the toolbar. Choose **+** to add another timeline or double-click a tab to rename it. The toolbar and ruler stay in place when the number of tabs changes.

- See the words of an imported or edited title on the timeline, even when the clip name is empty or its start is offscreen. Multiline titles keep their line breaks in the player and export.
- Open a layered edit with the tracks in view. The main picture stays near the center when space allows. More compact title and overlay rows leave room for sound, and the main picture gets a brighter background in the dark theme.

- The Windows source adds temporary placeholders during project, media and transcript loading. The animation stops after three passes and respects system motion preferences.
- The Windows source adds the rounded CoreCut icon, locally installed interface font support, shortcut demonstrations and a second default split shortcut. Packaged builds include the English Tiny model. Short captions at the end of a phrase retain their last word when timings are rounded.

- The next Windows build adds 20 effects, 20 transitions, more templates and the new sounds. About now lists the maintainer separately from the original copyright. The public Windows installer is unchanged.

## Website

- Follow Gilbert John Maskarino’s name to his maintainer profile, GitHub contributions and project credits.

- Share a shot from the homepage demo with its color adjustments. Open the web editor and try a four-second edit without an account.
- See GitHub file downloads for Windows, Android and the shared web ZIP. Each blog post now has an illustrated thumbnail, cover and social preview.

## [CoreCut Mobile 0.1.14 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.14)

- Swipe through templates, create an Orbit montage and replace shots while keeping their timing. Use AutoCut to sample a selection, then compare looks and transitions.
- Split, duplicate and restyle captions. Spotlight estimates word timing within each cue. Try the included Harbor subtitles on the sample.
- Preview and extract local audio. Adjust a photo with zoom, comparison and manually placed retouch regions.
- Choose video or GIF settings before export. Preview playback skips redundant draws on stills and keeps the latest seek for each video pane.
- Back up drafts before editing. Earlier builds cannot restore a backup that uses the new caption, portrait or Orbit settings.

## [CoreCut Mobile 0.1.13 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.13)

- Export a video-only WebM to MP4 at normal volume when the track list confirms there is no audio. This includes recordings with an open-ended first cluster. Audio tracks and incomplete metadata still go through the decoder.
- Open **Me → Settings → Error log** to review recent failures on this device. You can clear the history or open a GitHub draft containing a task code, platform, version and fixed prompts. You decide whether to submit it publicly.

## [CoreCut Mobile 0.1.12 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.12)

- Pinch the timeline or use the fixed zoom buttons. Drag either end of a selected video to trim it. Each drag is one undoable edit.
- Auto preview scales to the visible picture and adapts to missed frames. Export settings stay separate.
- Use Subject for local edge-based background removal on photos and video. Color key remains available for plain backdrops.
- Open menus sooner with a shorter transition, reuse search controls while typing and load gallery cards on the first visit.

- [Swipe through four animated scenes on Edit](mobile/README.md#swipe-through-editing-ideas) in CoreCut Mobile. Pause the animation or switch scenes with the arrow keys.
- Scroll to keep the video and photo buttons in reach while browsing the full tool grid. Return to the top to see your last scene and recent projects.

## [Windows 0.2.20](https://github.com/GilboyJohn/CoreCut/releases/tag/v0.2.20)

- Start from one of 536 templates and preview storyboards before adding media. The new variations use 21 original shot plans.
- Right-click tracks and clips for editing commands. Check both stereo channels beside the time display and keep the main picture track centered while scrolling.
- Import compatible motion, adjustment masks and local transitions from readable CapCut drafts. Inspect effects and masks before sharing.
- Recover missing media in Share & Sync. Background checks now detect changed files even when the size and modification time stay the same.
- Use the bundled 234 previews at startup. Setup recognizes 0.2.19 folders and offers to copy existing data. Back up your projects first.
- Install manually. The editor and installer are unsigned and Windows may show **Unknown publisher**. Automatic installation still requires trusted signatures.

## [CoreCut Mobile 0.1.10 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.10)

- Preview 536 templates, including 504 variations of 21 storyboards. [Start with sample footage](mobile/README.md#make-your-first-video).
- Choose local draft files and match media, adjust photos, sample a background color or add captions. Automatic transcription requires compatible on-device speech support.
- Save a short GIF or choose the video bitrate and check the estimated size. Up to 4K is available on compatible devices. Check fast movement carefully when using experimental interpolation.
- Back up important drafts. Install the signed Android preview over the existing app and use the same website and browser profile for web drafts.

## [Windows 0.2.19](https://github.com/GilboyJohn/CoreCut/releases/tag/v0.2.19)

- Group timeline and display size changes during a resize. Defer missing effect previews during playback.
- Recover a detached player when its title bar moves out of reach after a display change.
- Import more numeric shape-mask keyframes and keep each curve assigned to its own mask. Read the import report and check every privacy mask in the exported video.
- Confirm that an export reached the requested destination and contains data. Let the worker finish closing in the background.
- [Verify the checksum and install manually](README.md#get-started-on-windows). Setup and CoreCut.exe are unsigned. Windows may show **Unknown publisher**. Automatic installation requires matching trusted publishers.

## [CoreCut Mobile 0.1.9 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.9)

- Use photos and video together in [split screens](mobile/README.md#make-a-split-screen-or-save-a-reusable-layout). Replace one pane, undo the change or restore the composition from an encrypted project backup.
- Keep the app installed during Android upgrades. Export a backup before clearing browser data or switching devices. Use 0.1.9 or newer to open projects with video panes.
- The two downloads with the older Touch filename are compatibility copies for existing download buttons. They have the same contents and checksums as the corresponding Mobile downloads.

## [Windows 0.2.18](https://github.com/GilboyJohn/CoreCut/releases/tag/v0.2.18)

- Open [Templates](README.md#start-from-a-template) to make editable sequences, split screens and color treatments. Reuse the placement of compatible local CapCut text presets with new text and media.
- [Edit from the timeline toolbar](README.md#edit-from-the-timeline-toolbar). Split, trim, freeze, reverse, mirror, rotate and crop a selected clip. Open **More** on narrow panes for the remaining actions.
- Keep more tracks in view with compact text and audio rows. Drag a row edge to resize it or double-click to reset. Mixed tracks keep both visibility and sound controls.
- Open the effects library on first launch with 233 previews already rendered. These ship with both Windows downloads.
- Setup now checks the usual 0.2.17 installation folders. Choose **Copy my settings and portable projects** to transfer your data into a new folder. Verify your projects before retiring the previous installation.
- The installer and editor are unsigned. Windows may show **Unknown publisher**. [Verify the SHA-256 and install manually](README.md#get-started-on-windows). Automatic installation still requires matching trusted publishers.

## [CoreCut Mobile 0.1.8 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.8)

- Fix the unresponsive Android home screen in 0.1.7. The bundled editor can now load the saved-layouts module and checks every asset name during packaging. Install over 0.1.7 to keep local drafts.

## [CoreCut Mobile 0.1.7 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.7)

- Browse 24 editable sequences and eight split screens. Choose two to nine photos for a grid and replace individual panes. Undo, reopen and back up the new projects.
- Filter the gallery, save a layout or import a compatible local title layout. Review the timing and position of the placeholder text before exporting. Choose from 24 color looks.
- Tap to skip the new launch animation. It also respects the device’s reduced motion setting.

## [CoreCut Mobile 0.1.6 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.6)

- Tap a timeline clip to trim, split, change speed, duplicate or delete it. Swipe for adjustments and video volume. Press Escape or choose Back to return to project tools.
- The selected clip has a cyan outline. Tapping the current clip preserves the exact frame for Split. Keyboard users can move between tools with the arrow keys.
- Android now leaves room for the system bars and display cutout only once. Web and Android keep the same draft storage and update identifiers.
- Renamed CoreCut Touch to CoreCut Mobile. Existing drafts and `.cctouch` backups keep working under the new name.

## [CoreCut Touch 0.1.5 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.5)

- Back up an editable project and its original media to an encrypted .cctouch file. Restore a copy through Me on another device. Backups support up to 128 MB.
- Compare Auto enhance with your original frame. Adjust brightness, contrast and saturation locally and undo the result.
- Conflicting saves offer a separate copy. Stale Library actions no longer remove newer edits. Close older editor tabs before updating.
- Recover from interrupted Android saves. A failed transfer discards incomplete files and offers another attempt. Large real-time recordings stop at a memory limit with a clear error.

## [CoreCut Touch 0.1.4 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.4)

- Start on Edit with recent drafts, quick tools, a photo editor and six offline templates. Use the sample images or supply your own media.
- Search and sort the local Library, switch to grid view, favorite projects and restore them from Trash. Permanent deletion requires confirmation.
- Scrub beneath the centered playhead. Preview the edit full screen, find tools by name and open a clip’s effect from the timeline.
- Choose an output resolution and follow real export progress over a still frame. Confirm before stopping the export.
- The download page follows complete Windows and Touch releases independently and includes direct links when scripts are unavailable.

## [CoreCut Touch 0.1.3 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.3)

- Import a local CapCut draft as a new project after checking warnings and selecting its media. Touch rejects ambiguous filenames. Review every edit before sharing because masks, privacy blurs and some tracks do not transfer.
- Try the [Bay walk example](mobile/README.md#move-a-capcut-edit-into-corecut-mobile) to explore adjustable effects, transitions and motion curves. Split an animated clip without resetting its position.
- Preview quality adapts to the device. Editor animations respect reduced motion. Exports and update checks recover from more interruptions.

## [CoreCut Touch 0.1.2 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.2)

- The web editor offers **Update now** and **Later** when a new version is ready. Use Settings to check again.
- Wait for saved work and close other editor windows before switching. Reloading clears undo history.
- Open the releases page in your browser from Android Settings. The APK keeps its offline-only permissions.
- See the [Touch guide](mobile/README.md) for the first update from older versions and the limits of this preview.

## [Windows 0.2.17](https://github.com/GilboyJohn/CoreCut/releases/tag/v0.2.17)

- This release uses a manual install. The editor and installer are unsigned. Windows may show **Unknown publisher**. [Verify the download and copy your data](README.md#get-started-on-windows) before retiring the previous copy. Automatic installation still requires matching trusted publishers.
- Open the latest compatible local CapCut draft from Home. If a newer draft cannot be read, CoreCut tells you it opened an earlier one and records the skipped count.
- Detect whether supported local videos contain audio when the draft omits that information. This lets silent video export alongside separate sound.
- Fix an export failure during audio mixing on clips with thousands of volume keyframes.
- Copy profile data and update the Start shortcut without enabling PowerShell scripts.
- Search, sort and restore Library shortcuts. New timelines start with one lane. Place audio below picture, use **More** for extra tools and choose **Full**, **Half** or **Quarter** for playback without changing exports.
- The separate player retries its initial placement on another display until you move it. Effect thumbnails use a separate renderer on Windows.
- Center the startup window on the launch monitor at different display scales. Find installed copies under CoreCut in Start.
- On a fresh install, bring compatible preferences and editable local CapCut projects into the Library. Stop after a project or review the import report.
- Start tracks at 72 logical pixels. Drag the bottom of the track header to resize it and double-click to reset.
- Install a verified release from Settings or the startup prompt on signed Windows builds. Keep portable data and a rollback copy. Setup can import previous installations.
- Defer effect previews until the first Windows redraw. Run font discovery and the Show Log action in the background.

- Choose **Update now** or **Later** when a newer stable build is available. The prompt waits for playback, recording, export and open dialogs.
- Find project, editing and playback preferences in four Settings tabs. The shared desktop controls, Home, timeline, players and export dialog use the updated charcoal and cyan theme.
- Expand compatible nested draft edits into editable layers. Recover missing generated media from matching local archives, review the import report and check privacy masks before exporting.
- Try a separate import with `CoreCut.exe --smoke-import <draft> <destination>`. This keeps the source untouched.

### Also included from the 0.2.16 candidate

- Import a saved local CapCut draft from Home, review the import report and try the [Harbor example](examples/migration/Harbor). See [what carries over](README.md#what-carries-over).
- Index a folder of projects, search the Library and restore removed shortcuts without moving project media.
- Start new timelines with a single lane, place sound below pictures and expand the toolbar with **More**.
- Move a separate player to a second display and bring it back automatically if the display disconnects. Adjust preview quality without changing export resolution.
- Report a save conflict promptly when a folder occupies the project file's path. Keep the folder and any files inside intact.
- Preserve the final audio samples when video packets arrive out of playback order.
- Adjust H.264 average bitrate on Windows and limit the initial bitrate burst for short HEVC exports on NVIDIA GPUs. Prefer the Kvazaar software encoder for 8-bit HEVC when hardware encoding is off.
- Check the publisher and timestamp of the editor and installer during release verification. Keep private development builds separate. See [Windows signing](studio/windows/SIGNING.md).
- The repository [update launcher](studio/UPDATES.md) checks the editor's signature before launching. The optional `--publisher` flag checks an exact certificate subject. Download-only mode remains available for older builds.

## [CoreCut Touch 0.1.1 preview](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.1)

- On compatible devices, WebM export renders silent photo projects frame by frame. This keeps the intended frame count when drawing takes longer than a frame interval.
- Android can recover from a WebView renderer interruption. A native WebView crash can still require reopening the app. Keep a copy of original media.
- Video and audio projects still use real-time recording. See the [Touch guide](mobile/README.md) for export and device limits.

## [0.2.15 for Windows x64](https://github.com/GilboyJohn/CoreCut/releases/tag/v0.2.15) · 27 December 2026

- New desktop profiles select preview quality and proxy size from the CPU
  and available RAM. The editor respects saved hardware decoding preferences.
- New profiles check GitHub for stable versions on startup. Existing choices
  are preserved. The check never replaces the editor automatically.
- Use the optional [Windows launcher](studio/UPDATES.md) to verify and install
  a portable version side by side.

## CoreCut Touch 0.1.0 preview

- Install the [web editor](https://gilboyjohn.github.io/CoreCut/) on phones, tablets or computers, or use the offline Android APK.
- Trim and split clips, add timed titles, import SRT, mix audio and export locally.
- The hosted app updates between sessions.

## [0.2.14 for Windows x64](https://github.com/GilboyJohn/CoreCut/releases/tag/v0.2.14) · 27 December 2026

- Install CoreCut in a new per-user folder with the setup EXE, or extract
  the portable ZIP. Both include the editor, its runtime libraries and
  253 offline transitions, effects and sounds.
- Compare downloads with the SHA-256 file on the release page. The Windows
  executables are unsigned.

- Share an editable project directly with multiple computers on a private
  IPv4 network. A temporary invite lets each recipient download a copy or
  follow saved revisions. Each revision keeps its own edits and reuses
  unchanged media in the same receiving session.

## First public source edition · 27 December 2026

The desktop engine reports version 0.2.14. Use the Git commit to identify the
exact source you built when reporting a problem.

- **Desktop editor.** A dark start screen, project browser, templates,
  preferences, media tools, clip controls and timeline. About and help link to
  CoreCut's source, license and support pages.
- **Studio library.** Rebuild the 50 transitions, 50 video effects and 153
  synthetic sounds with the [Python generators](studio).
- **Local projects.** CoreCut uses its own application directory, file
  identifiers and portable settings. There is no automatic project migration.
  Start a new project from your media and keep backups of older projects.
- **Downloads.** Optional models use the [pinned publisher files](models/manifest.toml).
  CoreCut has no shared account service or hosted sound catalog.
- **Contributions.** The repository includes issue forms, a pull request
  template, checks for the core and document crates, studio tests, language
  validation and model consistency checks.

### Scope

The documented desktop build is for Windows x64. This source edition includes
no signed installers or mobile app. Other platforms, optional model downloads
and hardware-specific codecs require separate testing. Some language entries
retain their English wording. See [Contributing](CONTRIBUTING.md) to help.
