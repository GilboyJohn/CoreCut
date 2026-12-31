<p align="center"><img src="www/icon.png" alt="CoreCut" width="84" /></p>

<h1 align="center">CoreCut Mobile</h1>

<p align="center"><strong>Edit a short video on your phone and move the editable draft to another device.</strong></p>
<p align="center"><a href="https://gilboyjohn.github.io/CoreCut/">Open the editor</a> · <a href="https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.20">0.1.20 preview downloads</a> · <a href="#move-an-edit-between-devices">Move a project</a> · <a href="#try-a-four-second-edit">Try a sample</a> · <a href="#run-locally">Run locally</a> · <a href="../CONTRIBUTING.md">Contribute</a></p>

<p align="center">
  <a href="../assets/touch-home.png"><img src="../assets/touch-home.png" width="300" alt="The Edit tab shows a winter portrait, Try a sample, New video, Edit photo and four starter templates." /></a>
  <a href="../assets/touch-editor.png"><img src="../assets/touch-editor.png" width="300" alt="Sunset drive in the portrait editor with a five-second filmstrip and Vignette on the purple effect track." /></a><br />
  <sub>Start with your footage or open Sunset drive from Templates. Add a vignette and scrub the timeline to see it on the moving image.</sub>
</p>

> **0.1.20 preview.** Open [Me → Settings → Updates](#update-touch) to choose how the editor stays current. Existing Android users need one manual upgrade. Keep CoreCut installed to preserve local projects. If the new files are still being published, [0.1.19 remains available](https://github.com/GilboyJohn/CoreCut/releases/tag/touch-v0.1.19).

> **In the editor.** Browse 1,124 templates and preview 1,664 original sounds. Use a wide browser to edit a transcript or arrange your footage on the timeline. Export video-only WebM clips to MP4 at normal volume. Review recent failures in [Me → Settings → Error log](#review-an-error-report) before deciding whether to share a report. Higher video resolutions and on-device captions depend on your browser and device. Keep an encrypted backup of important drafts before you update.

> **Before upgrading.** Keep your original drafts and export a backup before trying new edits. Older builds cannot open backups with the new caption styles, portrait controls or Orbit effect.

## Wide web editor

Floating tools, menus and sheets use translucent edges in supported browsers. Turn on reduced motion to skip the entrance animations. When transparency is reduced or blur is unavailable the controls use a solid surface. The treatment stays outside the exported frame.

<p align="center">
  <a href="assets/toolbar-glass.png"><img src="assets/toolbar-glass.png" width="1000" alt="Text templates and floating editing controls surround the Golden hour portrait in the light editor." /></a><br />
  <sub>Open Text while working on a clip. The toolbars stay clear of the picture.</sub>
</p>

[Open CoreCut](https://corecut.org/touch/), use [GitHub Pages](https://gilboyjohn.github.io/CoreCut/) or [run locally](#run-locally) with a mouse or trackpad. The hosted editor updates separately from the Android and offline ZIP downloads. The wider layout appears at 960 × 560 CSS pixels or larger. Smaller windows and the Android app keep the compact layout. Resize the browser during an edit to switch layouts without closing the draft.

### Make a four-second title card

Use the hosted editor or [run the same build locally](#run-locally). The 0.1.20 ZIP includes the wide layout. The Android app uses touch controls.

<p align="center">
  <a href="assets/web-dashboard.png"><img src="assets/web-dashboard.png" width="800" alt="The wide dashboard shows Create new, Try a sample and a grid of starter projects." /></a><br />
  <sub>Start a blank canvas with Create new. Try a sample opens a project with a picture already in place.</sub>
</p>

1. Choose **Create new → 16:9**. Open **Elements** and choose **City countdown**. A four-second city shot appears on the timeline.
2. Open **Audio → Music**. Preview **Pocket Sun** and choose its **+** button. With Web Audio support, the soundtrack appears under the clip.
3. In **Filters**, search for **Candy shop** and apply it. Move the playhead to **00:02** and choose **Split at playhead**. Select the second half and choose **Transitions → Aurora**.
4. Move to **00:02.5**, choose **Text → Add heading**, type *After midnight* and select **Apply**. Play from the beginning to check the cut and title.

<p align="center">
  <a href="assets/web-sample.png"><img src="assets/web-sample.png" width="1000" alt="After midnight over a city skyline in the dark editor, with the split picture, soundtrack and title on the timeline." /></a><br />
  <sub>Select an item in Text layers to revise a title. The two halves of the picture can be edited separately.</sub>
</p>

**Save the result.** Choose **Export** and name the file. In a browser with the MP4 encoder, choose **480p**, **30 fps**, **Export MP4** and then **Save to device**. The sample should play for four seconds with sound. You can also save the current frame as an image. The available formats depend on your browser.

<p align="center">
  <a href="assets/web-export.png"><img src="assets/web-export.png" width="800" alt="Export settings beside the city preview with a filename, 480p resolution and a video export action." /></a><br />
  <sub>Check the output size, frame rate and filename before saving the video.</sub>
</p>

### Try a storyboard

The gallery has 1,124 layouts including variations. It combines 600 shared templates with 500 mobile edits and 24 new storyboards. On a wide screen, choose **Create new → Templates**. Search for **Night train diary** and select **Create sample project**. Four shots fill 7.8 seconds. In the same project open **The invitation → Append sample sequence** to reach 15.3 seconds. **Undo** removes the entire addition.

<p align="center">
  <a href="assets/web-storyboard.png"><img src="assets/web-storyboard.png" width="800" alt="Night train diary open in Templates with four shots and two editable titles underneath a lantern street." /></a><br />
  <sub>Scrub between shots to review the framing, titles and entrances before replacing the sample pictures.</sub>
</p>

<p align="center">
  <a href="assets/web-sequence.png"><img src="assets/web-sequence.png" width="800" alt="A storyboard dialog shows the order of the pictures, shot lengths and choices for adding media." /></a><br />
  <sub>Choose your files in shot order or append the sample to the current project.</sub>
</p>

Choose **Import CapCut layout** in Templates to bring in a compatible, unencrypted local layout. Review its placeholder titles and supply your own pictures. CoreCut keeps supported timing and framing, strips the source words and file paths and omits unsupported fonts, masks and effects. Removing a saved layout leaves the projects made from it intact.

<p align="center">
  <a href="assets/storyboard-compact.png"><img src="assets/storyboard-compact.png" width="268" alt="Night train diary previews After Hours above Use template and Try template on a phone." /></a>
  <a href="assets/storyboard-phone-edit.png"><img src="assets/storyboard-phone-edit.png" width="268" alt="The compact timeline shows the four-shot edit with a rain effect and two titles." /></a><br />
  <sub>On a phone, open the preview and choose Use template to edit the individual shots.</sub>
</p>

### Build a scene with your own footage

1. Choose **Create new**, select an aspect ratio and drop a video or photo on the canvas. **Upload** opens the file picker. For multiple files, confirm the order before editing. A new video uses your format and closing title preferences. Choose **Original** to let CoreCut choose portrait or landscape from the first shot. **Media** shows the sources already used in this project. Drag a source onto a clip to insert another editable copy. If you choose a filter before adding several files, it applies to the first clip after you confirm their order.
2. Select a clip on the timeline. Drag the picture or a corner handle to change its position or size. Use the toolbar above the picture to rotate it or flip it horizontally. **Pan canvas** and the zoom menu change only the view. Double-click the canvas to fit it again.
3. Press **Space** to play or pause. Use **Left** and **Right** to step by 1/30 second, or hold **Shift** to step by a second. Press **S** at an interior point to split the clip. Drag across a clip to scrub, or drag an edge handle to trim video. Right-click a clip for editing options. Undo with **Ctrl+Z** or **Cmd+Z**. Use the slider beside the playback controls to zoom the timeline. The clock shows minutes, seconds and frames at 30 fps.
4. Pause playback. In **Filters**, hover over a look or focus it with **Tab** to preview it. Use **View all** to open a group or search by name. Drag an effect or transition to a clip, or click a tile to apply it to the current clip. **Templates** applies the look and motion to one clip. Start complete layouts from the dashboard. Select the heart on a tile to save it locally. The heart beside the search field shows favorites for that panel.

**Elements** has 24 moving backgrounds, 30 stills, six static avatar illustrations, 36 stickers and shapes, and 28 backdrops. Choose a swatch in **Brand kit**, then search Elements for **Brand** to use that color on a shape or as a solid background. Moving backgrounds use editable pictures and effects. You can change or remove the motion after inserting a shot. An avatar uses the image overlay. Review the replacement prompt if you already have one.

<p align="center">
  <a href="assets/web-elements.png"><img src="assets/web-elements.png" width="800" alt="The Elements panel shows motion shots, still pictures and portraits next to a breaking wave." /></a><br />
  <sub>Choose a picture to start an edit or drag it onto the timeline. Save a favorite to find it again in the same browser.</sub>
</p>

In **Audio**, switch between **Music** and **Sound effects**. Search, open a category or sort the results. The play button stops the previous preview. Confirm before replacing a soundtrack, or use **Undo** to restore it. Browsers without Web Audio offer a WAV download in the wide panel. To bring in your own sound, expand **Add or extract local audio**.

<p align="center">
  <a href="assets/web-sounds.png"><img src="assets/web-sounds.png" width="800" alt="Sound effects with category covers, preview controls, favorites and add buttons beside a wave clip." /></a><br />
  <sub>Select a category such as Risers to narrow the list before previewing a sound.</sub>
</p>

### Design titles and save a brand kit

**Text** offers 196 layered templates, 18 single-layer designs and six lettering effects. The 160 new designs share their headings, second lines and typefaces with the Windows source build.

- **Phone or tablet** — Tap the text track, then **Add text** if a list appears. Choose **Text templates → Openers → City Limits**. Search by words or typeface, or use **Next** to browse twelve cards at a time.
- **Wide browser** — Choose **Text → Templates**. Search **City Limits** or **Abel** and select the card.
- **Both layouts** — Type **NORTH PIER** in **Layer 1**, keep the subtitle and choose **Add text layers**. One **Undo** removes both new lines. Edit either line independently to change its typeface or timing.

<p align="center">
  <a href="assets/title-openers.png"><img src="assets/title-openers.png" width="285" alt="Openers category on a phone, showing the first of two pages of title designs." /></a>
  <a href="assets/title-compose.png"><img src="assets/title-compose.png" width="285" alt="City Limits with the heading changed to NORTH PIER, a separate subtitle, timing fields and Add text layers." /></a><br />
  <sub>Compare the cards, then edit each line and preview the placement before adding the pair.</sub>
</p>

The offline editor includes 160 font families in a 9.9 MiB pack. It loads faces as they come into view. Some fonts cover Latin text only. Check your own lettering before export. For the individual notices, choose **Me → Settings → Credits and licenses → Title font licenses** or open the [font list](www/title-fonts.txt).

**Wide editor** — Pick a template and edit its lines, or open **Text FX** to build a treatment yourself. Expand **Text layers** to find and edit an existing heading.

<p align="center">
  <a href="assets/web-text.png"><img src="assets/web-text.png" width="800" alt="The dark Text panel beside a layered Tideline heading over a wave." /></a><br />
  <sub>Choose a title design and change the words while keeping its layout.</sub>
</p>

<p align="center">
  <a href="assets/web-designer.png"><img src="assets/web-designer.png" width="800" alt="Text FX controls for the lettering on WAVE, previewed over a sunset sailboat." /></a><br />
  <sub>Compare the lettering preview with the full scene before applying it.</sub>
</p>

Choose **Brand kit → New brand kit**. Give the kit a name, choose one of five swatches and select a title typeface. **Add branded title** uses those settings. You can keep up to 12 named kits in this browser. The media shown comes from the current draft. Deleting a kit leaves existing titles intact.

<p align="center">
  <a href="assets/web-brand.png"><img src="assets/web-brand.png" width="800" alt="Saltwater Studio selected in Brand kit with five swatches, a typeface selector and project media." /></a><br />
  <sub>Select a swatch and a typeface before adding a title to the current project.</sub>
</p>

**Brand kit → Local library → Add brand files** saves chosen images, videos and audio for other drafts in this browser. Use **Save a preset** for the active color, a title style or clip adjustments. The library holds up to 48 items with a combined 64 MiB of original media across all kits. In a second draft choose a saved image and **Place as logo**. Removing the saved file leaves the placed copy in that project. Keep a separate backup of the originals.

<p align="center">
  <a href="assets/web-brand-library.png"><img src="assets/web-brand-library.png" width="800" alt="Saved files and presets in the local library with a small logo over a monochrome portrait." /></a><br />
  <sub>Reuse the logo and saved adjustments across projects without selecting the original files again.</sub>
</p>

### Caption a scene and edit by transcript

**Captions** can write one line at the playhead, spread pasted lines over a duration or import a file. Try [the four-second subtitles](examples/harbor.srt) using **Import SRT**. SRT, ASS, SSA, LRC and WebVTT import plain text and timing, up to 1,000 cues per file, 1 MiB and 240 characters per cue. Split, merge or retime lines as needed.

<p align="center">
  <a href="assets/web-captions.png"><img src="assets/web-captions.png" width="800" alt="Generate captions offers automatic recognition, writing, file import, lyrics, pasting and caption styles." /></a><br />
  <sub>Choose the source of the words. You can type or import captions without speech recognition.</sub>
</p>

**Auto captions** uses up to five minutes of speech on supported devices. **Auto lyrics** tries the same recognizer on the vocal track. Check the result against the recording. For timed lyrics, an LRC file keeps the supplied timing. In **Transcript**, choose a language and a source before transcribing. The Audio source requires a soundtrack.

<p align="center">
  <a href="assets/web-transcribe.png"><img src="assets/web-transcribe.png" width="800" alt="The Transcript panel asks for a spoken language and a source before transcription." /></a><br />
  <sub>Choose the video, soundtrack or mix. Select a local engine and review the transcript before applying it.</sub>
</p>

Search and select a line to seek. **Find and replace** and **Remove filler words** show proposed edits for review. A text correction leaves the picture intact. To remove footage, select the scissors beside a line and confirm. Later clips and titles move earlier. **Undo** restores the cut. This works at caption boundaries and requires a project without a separate soundtrack. Save plain text, SRT or VTT. Shortening a project hides later cues and undoing the trim restores them.

<p align="center">
  <a href="assets/web-transcript.png"><img src="assets/web-transcript.png" width="800" alt="Search results and timed lines in Transcript with the selected line visible on the sunset shot." /></a><br />
  <sub>Select a line to check its timing. Review the cut before deleting any footage.</sub>
</p>

### Compare effects, transitions and filters

The wide editor shows 99 effect choices, including eight body effects, 88 transitions and 80 filter choices. Counts include neutral settings. Use the slider where available to adjust the result. The body treatments approximate the subject and can miss fine edges. Transitions reveal the incoming image and do not blend two independent video streams.

<p align="center">
  <a href="assets/web-effects.png"><img src="assets/web-effects.png" width="800" alt="Video effects organized by category next to a portrait and the timeline." /></a><br />
  <sub>Hover over a treatment or focus it with the keyboard before selecting it.</sub>
</p>

<p align="center">
  <a href="assets/web-body.png"><img src="assets/web-body.png" width="800" alt="Body effects show a subject outline on the selected portrait." /></a><br />
  <sub>Check the edges against a contrasting background and adjust the intensity.</sub>
</p>

<p align="center">
  <a href="assets/web-transitions.png"><img src="assets/web-transitions.png" width="800" alt="A transition gallery with duration settings and a selected cut on the timeline." /></a><br />
  <sub>Choose the incoming clip and change the length of its reveal.</sub>
</p>

<p align="center">
  <a href="assets/web-workspace.png"><img src="assets/web-workspace.png" width="800" alt="Filter categories and a tinted portrait above the timeline." /></a><br />
  <sub>Search for a look, then compare the result in the player before applying it to more clips.</sub>
</p>

### Continue on a smaller screen

Resize the same browser window to switch between layouts. The compact view has its own controls. The browser stores drafts per site and profile. Reopen the same address and wait for **Saved locally** before closing. Use **Media → Back up project** to keep a separate copy. The timeline supports 32 sequential clips, one soundtrack and one image overlay. Under **Me → Settings**, turn off **Show recent projects on Edit** to hide recent items. Drafts remain in **Library**.

<p align="center">
  <a href="assets/web-compact.png"><img src="assets/web-compact.png" width="270" alt="The compact editor shows a wave, a stacked timeline and touch controls in a portrait window." /></a><br />
  <sub>The current draft stays open when the wide editor switches to touch controls.</sub>
</p>

The interface uses CapCut Sans Text when available on this device and includes [Inter](www/inter-license.txt) for offline use. Project titles retain their selected typefaces.

### Loading saved projects

Open **Edit** on a phone or **Recent projects** in a wide browser. While the local library opens, placeholders mark the positions of your projects. If the list is already visible, a refresh keeps it in place. Choosing a project shows the preview and timeline outline only if opening takes more than a moment.

<p align="center">
  <a href="assets/loading-projects.png"><img src="assets/loading-projects.png" width="270" alt="The phone Edit screen reserves five spaces for recent projects below New video and Edit photo." /></a><br />
  <sub>A delayed library read on the compact editor. The row clears when the saved projects or the empty state arrive.</sub>
</p>

For a repeatable check, use the [browser test setup](#tests-and-android-builds) and run `node mobile/tests/loading.cjs` from the repository root. It delays a local read, opens a sample and simulates a media error. Expect a pass at both 390 and 1440 pixels. Run `node scripts/website_loading.cjs` for a similar test of the preview, counts, blog images and video details tool. Both checks intercept requests locally.

## Timeline controls

Select a shot to see its tools. In a wide browser window, the row above the ruler keeps playback and timecode centered between the edit tools and zoom controls. Narrow the window and choose **More timeline tools** for the remaining commands. On a phone, swipe along the tool row.

The right rail opens picture, sound and speed controls. Hide the left panel for more room. If a portrait image fills a landscape project, the corner handles stay within reach.

<p align="center">
  <a href="assets/timeline-controls.png"><img src="assets/timeline-controls.png" width="1000" alt="Four shots in Night train diary with a selected street scene, four resize handles, a title and a Rain effect." /></a><br />
  <sub>Drag a corner to resize the shot. The cyan border identifies the part you can grab.</sub>
</p>

1. Move inside a shot. Press **S** or **Ctrl+B** to split it, then **Ctrl+Z** to undo. **Q** and **W** trim the left or right side to the playhead. Leave at least 0.1 seconds on either side of a split.
2. Use **Left** and **Right** to step a frame at 30 fps. Hold **Shift** to step one second. **Up** and **Down** move between cuts. Press **N** to toggle snapping to cuts and caption edges.
3. Turn on **Keep playhead centered** and scrub the filmstrip. **−** and **+** adjust the zoom, and **0** fits the edit. **F** inserts a two-second freeze frame. Check the soundtrack and caption timing after changing duration.

**Reverse clip** creates a new clip with reversed sound and the current picture adjustments. It accepts up to 30 seconds of video at up to 1080p and 30 fps. The device needs a supported encoder and enough memory. **Extract audio** moves the selected clip’s sound to the single audio lane at its timeline position. The clip must end within the first minute. Confirm any soundtrack replacement. Undo restores the previous edit.

Press **?** or choose the keyboard button for help. On a phone, close the clip tools and swipe along the main tool row to **Shortcuts**. Open **Trim**, **Split**, **Zoom** or **Captions**. With reduced motion, choose **Play animation** to start the example.

<p align="center">
  <a href="assets/shortcut-guide.png"><img src="assets/shortcut-guide.png" width="265" alt="Phone help sheet with Trim selected and a Play animation button." /></a>
  <a href="www/help-trim.gif"><img src="www/help-trim.png" width="510" alt="Trim example showing the two cyan handles. Open the image to watch the trim." /></a><br />
  <sub>Grab either end of a video to trim it. The four demonstrations are available offline after installation.</sub>
</p>

## Swipe through editing ideas

Open **Edit** to explore four animated examples. The same artwork is available in the offline download.

1. On **Edit**, swipe the banner left or right. Tap the four short bars to advance one scene, or use the arrow keys while a banner control has focus.
2. Tap the headline to try the sample, browse templates, add motion or make a montage. For a montage, select several photos or clips. The editor puts them in order with short cuts and a wipe between shots.
3. Scroll down. The banner and recent projects fade out as **New video** and **Edit photo** shrink into a pinned row. Tap the plus to start a video or the picture icon to edit a photo. Scroll back up to return to the same scene.

Use **Pause animation** beside the CoreCut logo to hold a frame. If your device requests reduced motion, each scene stays still and you can still switch scenes. All four use bundled artwork and work offline once the editor has cached the update.

<p align="center">
  <a href="assets/edit-montage.png"><img src="assets/edit-montage.png" width="260" alt="Five example photos above Make a montage on the fourth Edit panel." /></a>
  <a href="assets/edit-compact.png"><img src="assets/edit-compact.png" width="260" alt="The plus and picture buttons stay at the top while the editing tools scroll beneath them." /></a><br />
  <sub>Swipe to Make a montage, then scroll down to reach more tools without losing the creation buttons.</sub>
</p>

Scroll to **All tools** to browse 27 tools and formats. The four most recent tools stay at the top for this session. **Me → Help Center** opens editing, project and playback answers on this device.

<p align="center">
  <a href="assets/all-tools.png"><img src="assets/all-tools.png" width="268" alt="All tools groups video, photo and project actions." /></a>
  <a href="assets/help.png"><img src="assets/help.png" width="268" alt="Help Center shows editing questions that work offline." /></a><br />
  <sub>Find a tool by task or open an answer without leaving the editor.</sub>
</p>

## Make your first video

On **Edit**, choose **New video** to select videos or photos, or **Edit photo** to open one image on a full-screen canvas. The strip beneath these buttons shows up to four recent projects. Before your first save, it offers templates to try.

To recreate the five-second edit above without choosing any personal files, follow these steps.

Mobile 0.1.18 has 1,124 editable templates. The Windows source build shares 600 of them. Another 500 pair 25 mobile storyboards with 20 cuts each, and 24 are new sequences. Search **Field notes** to narrow the list to 24 cuts. Select a card and choose **Preview** for a sample sequence, or hover with a pointer. Reduced motion keeps the preview still. Use **Show more** for the next 24 results.

1. Open **Templates → Travel**, search for **Sunset drive** and choose **Try template**. The sample opens as an editable portrait project.
2. Tap **Effects → Vignette → Apply**. Press **Play** to see the slow zoom. Drag the filmstrip beneath the white playhead to inspect a frame.
3. Tap **Export** or the resolution beside it. Choose a size and frame rate, then **Export** or **Export WebM**, whichever your device offers. Keep the window visible and the screen unlocked until **Save to device** appears. Choose **Save to device**.

<p align="center">
  <a href="assets/templates.png"><img src="assets/templates.png" width="260" alt="Filter portrait templates by clips and duration or start Auto cut. Two step and Street eats use the new sample scenes." /></a>
  <a href="assets/progress.png"><img src="assets/progress.png" width="260" alt="The 480p export shows frames completed and estimated time remaining for Golden hour." /></a>
  <a href="assets/library.png"><img src="assets/library.png" width="260" alt="The Library lists five saved projects with covers, edit dates, media sizes and running times." /></a><br />
  <sub>Find a template, follow the export and reopen your editable draft from Library.</sub>
</p>

### Try a weekly recap

Choose **Templates → Recap → Creator week in review**. Play the preview and watch for the Midweek title. Choose **Try template** for a 9.4-second project with seven shots, three editable titles and the Sunroom look. To supply your own shots, choose **Use template**. Check title positions after replacing a shot with a shorter clip.

<p align="center">
  <a href="assets/creator-week-gallery.png"><img src="assets/creator-week-gallery.png" width="260" alt="Recap is selected and Creator week in review appears first in the gallery." /></a>
  <a href="assets/creator-week-midweek.png"><img src="assets/creator-week-midweek.png" width="260" alt="Preview of the Midweek title over the bundled mountain scene." /></a>
  <a href="assets/creator-week-editor.png"><img src="assets/creator-week-editor.png" width="260" alt="Editable portrait project with the My week, Midweek and The weekend titles." /></a><br />
  <sub>Find the template, preview the Midweek cue, then edit the seven shots and three titles.</sub>
</p>

**Compare cuts.** Search for **Two step** and compare **Quick three** with **Fast forward**. Swipe up or down between matching templates. Tap **Preview** to play the storyboard. The hover sample shows up to six shots. The heart adds a template to **Favorites**. Sharing a built-in template sends its name and link without your media. Choose **Try template** for the complete, editable sequence. Filter by clip count, duration, ratio and look, or choose **Auto cut** for a quick montage. These are original CoreCut edits. They contain no CapCut creator media or licensed music.

**Use your own footage.** Choose **Use template** and select photos or videos in the system picker. Only the files you select appear in the gallery. Use **All**, **Videos** or **Photos** to filter them. Repeated shots share a color. **Undo** reverses a fill, move or removal.

1. Select **Move in color**, add two photos and check the repeated slot. Tap **Next** to see the three shots.
2. Pick a shot and choose **Replace** to change only that position. A replacement video must cover the entire slot.
3. Choose **Audio** or **Text**, or **Edit more** to continue in the timeline. The editable draft is saved locally.
4. To try the animated mosaic, open a built-in template and choose **Orbit remix → Try template**. This rotates nine pictures around a center point. Use **Edit → Replace a pane** to change a tile.

<p align="center">
  <a href="assets/template-reel.png"><img src="assets/template-reel.png" width="268" alt="Full-height preview with a favorite toggle, next and previous controls, and Use template." /></a>
  <a href="assets/picker-template.png"><img src="assets/picker-template.png" width="268" alt="Move in color fills three timed slots from two selected photos." /></a>
  <a href="assets/review-slots.png"><img src="assets/review-slots.png" width="268" alt="The third shot is outlined and ready for replacement." /></a><br />
  <sub>Choose a template, review the repeated shots and replace one clip.</sub>
</p>

### Pick shots and try AutoCut

Open **Edit → AutoCut**, choose your own media, then tap **Pick for me**. It takes up to eight evenly spaced items from the visible selection in file order. Undo restores your previous order. Each shot uses up to two seconds. Open **AutoCut** to try a category and a look, then play the result. **Cancel** restores the montage. **Done** applies the look as a single undoable change. Reopen **AutoCut looks** from the editor.

<p align="center">
  <a href="assets/picker-autocut.png"><img src="assets/picker-autocut.png" width="268" alt="Eight shots chosen from the visible media." /></a>
  <a href="assets/autocut-looks.png"><img src="assets/autocut-looks.png" width="268" alt="Cinema is selected in the Recap collection beside Edit." /></a>
  <a href="assets/orbit-recap.png"><img src="assets/orbit-recap.png" width="268" alt="Nine sample images form an animated tunnel in Orbit recap." /></a><br />
  <sub>Try different grades and transitions before keeping a cut, or open the Orbit remix.</sub>
</p>

### Choose or extract sound

In the compact editor, open **Audio → Browse sounds → Library**. Filter by Music or SFX, choose a category or search by name, tempo or keyword. Try **Lemon Press** for a 108 BPM bossa loop, **Tin Comet** for chiptune or **Pond frog** for a short wildlife effect. The 192 four-bar loops and 1,472 effects use [CC0](../studio/AUDIO-LICENSE.md). The editor creates the requested WAV on this device. No catalog account is needed.

Tap the play icon to preview, then **Add** to play the sound once from the start. There is one soundtrack. **Replace** asks before changing it. Use **Undo** to get it back. If this browser cannot play WAVs through Web Audio, use a browser with audio decoding support. Previously saved media stays in the draft.

<p align="center">
  <a href="assets/sound-music.png"><img src="assets/sound-music.png" width="268" alt="Bossa results with tempo, duration and an Add button for Lemon Press." /></a>
  <a href="assets/browse-sounds.png"><img src="assets/browse-sounds.png" width="268" alt="Originals with a selected field recording and volume at 70 percent." /></a><br />
  <sub>Compare loop tempos or preview your own file. The CC0 label applies only to the built-in library.</sub>
</p>

Choose **Audio → Browse sounds → Originals** to search local sources, or open **Extract audio** and choose a video. Press **Preview**, adjust volume, then **Use sound** or **Replace soundtrack**. The picker accepts files up to 32 MiB and 60 seconds. Video extraction depends on the device decoder and uses the full original audio, including material outside the trim. Check the result before sharing.

### Try an effect and a clip entrance

From the local sample choose **Effects → City bokeh** and adjust intensity. Choose **Apply**, then **Transitions → Mosaic → Apply**. Play from the beginning to see tiles reveal the picture while the lights move. This release adds 12 effects and 12 clip entrances. An entrance reveals the selected picture over at most half the clip. It does not overlap the preceding shot.

<p align="center">
  <a href="assets/motion-entrance.png"><img src="assets/motion-entrance.png" width="268" alt="Mosaic selected with a 0.48 second entrance duration." /></a><br />
  <sub>Select Mosaic and set how quickly the tiles appear.</sub>
</p>

<p align="center">
  <a href="assets/motion-wide.png"><img src="assets/motion-wide.png" width="800" alt="Wide editor with Lens sweep applied and preview tiles for the effects." /></a><br />
  <sub>Open Effects, select View all beside Motion, then choose Lens sweep to move a band of light across the shot.</sub>
</p>


### Make a split screen or save a reusable layout

This release includes 1,092 sequences, eight split screens and 40 filter presets. The brief CoreCut Mobile animation on launch is skipped when your device requests reduced motion. Tap anywhere to dismiss it.

<p align="center">
  <a href="assets/splash.png"><img src="assets/splash.png" width="245" alt="The CoreCut Mobile launch mark centered on a dark screen." /></a>
  <a href="assets/split-templates.png"><img src="assets/split-templates.png" width="245" alt="Split screen gallery showing layouts with two, three, four and five panes." /></a>
  <a href="assets/split-editor.png"><img src="assets/split-editor.png" width="245" alt="A square four-photo split screen in the editor with a four-second timeline." /></a><br />
  <sub>Open Templates, choose Split screen and try the four-photo layout.</sub>
</p>

1. Choose **Templates → Split screen → Split screen · 4 → Try template**. Four photos share a square frame for four seconds. Choose **Edit → Replace a pane**, select **Photo 2** and choose another photo or a video.
2. Choose **Filters** in the editor for a single-clip look. Try **Silver** or **Lush**. The filter applies to the full composition. **Original** removes the grade.
3. For your own template, choose **Templates → Import** and select a readable local preset or draft JSON under 12 MB. Name it, choose **Save layout** and find it under **Saved**. Use **Remove layout** to remove the layout while keeping projects made with it.

The importer keeps timing for up to 32 adjoining picture slots of 0.1 to 60 seconds each, a supported aspect ratio and up to 64 text positions. A set of two to nine simultaneous picture tracks of equal duration becomes a split screen. Original words become **Your text**. Titles and framing are approximate. Masking, privacy blurs, audio, stickers, special fonts, effects, keyframed motion, encrypted files and online template links do not carry over. Inspect the result before sharing. Keep source files and use only media you have permission to use.

Saved layouts are local to this site and device. Backups include the full source file for every pane. Use 0.1.9 or later to reopen a split screen with videos. Clearing app or site data can erase local layouts.

Save web assets with LF line endings. Run `python -I -B mobile/version.py --check` before packaging. The update test verifies the same bytes that the service worker caches.

The shared templates are generated from the [desktop definitions](../src/crates/corecut-host/src/templates/catalog.json). The [mobile editions](www/editions.js) add shot timing, framing and motion. After changing the catalogue, run `python scripts/sync_templates.py` and `python mobile/version.py` at the repository root. Check the generated files with `python scripts/sync_templates.py --check` and `python mobile/version.py --check`.

**Find a tool.** The **Tools** tab opens editing shortcuts and the Story, Post and Film formats. Inside an edit, tap the magnifying glass to search for tools, or swipe along the bottom toolbar. Use the plus button at the end of the filmstrip to append footage.

### Combine videos and photos

1. Choose **Templates → Split screen → Split screen · 3 → Use template**. Select a photo followed by two videos. The photo fills the top row and both videos play below it. Layouts accept two to nine videos or photos in reading order.
2. Tap the clip and choose **Trim** or **Speed** to change all panes together. Trim up to the end of the shortest video, with a 60-second limit. The first video in reading order supplies the clip’s sound. Use **Volume** or **Mute clip** to change it.
3. Swipe the clip tools to **Replace pane**, choose **Video 2** and pick another file. A shorter video can shorten the whole clip. Tap **Undo** to restore the previous edit. If playback stalls, try lower-resolution videos or replace a pane with a photo.

<p align="center">
  <a href="assets/video-grid.png"><img src="assets/video-grid.png" width="260" alt="A portrait sits above two video panes showing a red umbrella and a city street. The timeline has one selected clip." /></a>
  <a href="assets/video-panes.png"><img src="assets/video-panes.png" width="260" alt="The Replace a pane menu lists Photo 1, Video 2 and Video 3 with individual previews." /></a><br />
  <sub>Both videos play together. Replace either one without rebuilding the layout.</sub>
</p>

### Edit one clip

<p align="center">
  <a href="assets/phone-timeline.png"><img src="assets/phone-timeline.png" width="300" alt="A portrait preview above the fixed playhead, Cover, Auto CC and a transition button between two shots." /></a><br />
  <sub>Tap a cut to change the incoming clip’s entrance. Pinch outward to reveal transitions on short clips.</sub>
</p>

In the 0.1.20 source build, move the playhead to a frame and choose **Cover → Use this frame**. The Library keeps that picture through later edits. Choose **Use first clip** to reset it. The cover stays on this device and does not change the movie or backup.

Tap the magnet to snap to nearby cuts when scrolling settles. On smaller screens use **Snap** in the scrolling toolbar. **Auto CC** opens the same review as **Captions → Auto captions**. When trim handles are active, tap **Back** before choosing a transition between clips. The entrance animates the incoming clip and does not overlap two videos.

Tap a clip in the filmstrip to open its editing tools. The rest of the timeline stays visible.

1. Open **Templates → Move in color → Try template**. Drag the middle clip under the playhead and tap it. The cyan outline marks the clip you are editing. The preview stays on the frame you chose.
2. Choose **Trim**, **Split**, **Speed**, **Duplicate** or **Delete**. Split needs at least 0.1 seconds on each side of the playhead. You can undo a change with the curved arrow above the timeline. Delete is unavailable on the only clip in a project.
3. Swipe the tools for more options, including **Transform**, **Adjust** and **Move left**. Video clips also have **Volume**. Tap **Back** in the bottom row or tap the preview to return to the project tools.

**Zoom and trim a video.** Open **New video** and pick a clip. Spread two fingers on the timeline or tap **+** beside the ruler to zoom in. Pinch inward or tap **−** to zoom out. The center line stays on your frame. The range is 0.25× to 8× with a lower maximum for very long edits. Drag with one finger to scroll.

Tap the clip to show its two cyan handles. Drag either edge inward to shorten it or back out to restore footage. Release to commit one change. Tap a handle for numeric Trim controls, or focus it and press Left or Right for a 0.01 second source adjustment. Hold Shift for 0.1 second steps. For a still picture, use **Duration**.

<p align="center">
  <a href="assets/handles.png"><img src="assets/handles.png" width="300" alt="At 2× zoom the second sunrise clip has cyan trim handles on its left and right edges." /></a><br />
  <sub>Drag a cyan edge to set the start or end of a video. Undo restores the previous cut.</sub>
</p>

With a keyboard, focus the clip and press **Enter**. Use the arrow keys to move between tools and **Escape** to return to the clip.

<p align="center">
  <a href="assets/clip-tools.png"><img src="assets/clip-tools.png" width="300" alt="The second clip of Move in color has a cyan outline. Trim, Split, Speed, Duplicate and Delete appear below the timeline." /></a><br />
  <sub>Tap the middle clip to edit it without moving the playhead.</sub>
</p>

### Adjust a clip with Auto enhance

Pause on a representative frame and choose **Auto enhance** in the editor. Compare **Original** and **Enhanced**, then tap **Apply enhancement**. CoreCut Mobile samples the frame on your device and suggests brightness, contrast and saturation for the entire selected clip. Fine-tune those values in **Adjust** or tap **Undo**. Try a different frame if the scene changes from shade to bright sunlight.

<p align="center">
  <a href="assets/enhance.png"><img src="assets/enhance.png" width="300" alt="Auto enhance shows the Golden hour preview, Original and Enhanced choices, and three suggested adjustments." /></a><br />
  <sub>Compare the two looks before applying the suggested settings to Golden hour.</sub>
</p>

### Edit a single photo

Choose **Edit photo**, select an image and open **Crop**, **Smart lighting** or **Filters**. The photo fits the nearest supported canvas. Use **Ratio** to change the frame. Choose **HD**, **FHD** or **4K** at the top and tap **Save → Save to device**. The PNG has a long edge of 1,280, 1,920 or 3,840 pixels. A larger canvas cannot recover missing detail.

<p align="center">
  <a href="assets/photo-editor.png"><img src="assets/photo-editor.png" width="285" alt="A sunset fills the still editor above Crop, Adjust and Smart lighting." /></a>
  <a href="assets/photo-filters.png"><img src="assets/photo-filters.png" width="285" alt="Filter thumbnails preview different grades on the same sunset." /></a><br />
  <sub>Use the lower row to switch tools while keeping the picture in view.</sub>
</p>

Choose **Studio → Back up project** to keep an encrypted editable copy, or **Studio → Video editor** to open the timeline. Photo-mode backups require Mobile 0.1.11 or later. Use 0.1.12 or later to restore projects with Subject cutouts. Existing video backups still open.

Pinch or use the zoom button to examine details. Drag to pan. Preview zoom leaves the exported crop unchanged. Choose **Enhance → Extra detail** to add local sharpening. Use **Compare with original** to check the result. After edits, **Leave** returns to the Library once the save succeeds.

**Edit → Retouch** opens Face, Body, Hair and Edit more. Choose a region, tap the preview to place it and adjust the sliders. These are manual, fixed areas for fill light, warmth and contrast. They do not track a moving subject. Turn off **Guide** to inspect the result.

<p align="center">
  <a href="assets/detail-levels.png"><img src="assets/detail-levels.png" width="268" alt="Extra detail compares a locally sharpened photo." /></a>
  <a href="assets/portrait-tools.png"><img src="assets/portrait-tools.png" width="268" alt="Face, Body and Hair controls below the preview." /></a>
  <a href="assets/photo-leave.png"><img src="assets/photo-leave.png" width="268" alt="The photo editor offers Leave or Cancel after edits." /></a><br />
  <sub>Inspect a photo at higher magnification and keep the editable version in the Library.</sub>
</p>

### Crop a photo and remove a solid background

1. Open **Try a sample** and swipe through the editing tools. Use **Crop** to trim each edge and straighten the shot. **Compare** switches to the original and back.
2. In **Retouch**, adjust exposure, warmth, tint, shadows, highlights and sharpness. Choose **Apply**, reopen the draft and check that the changes are still there.
3. Choose **Remove background → Subject** for a photo or video. Tap inside the object to keep, or move the **Subject X** and **Subject Y** sliders. Choose **Replace with**, adjust **Tolerance** and **Feather**, then use **Compare** before you apply. **Save transparent PNG** saves a single frame.
4. For a solid backdrop choose **Color key** and tap its color. Matching areas on the subject can also disappear.

**Subject works best with distinct edges.** It estimates the foreground locally on each frame using a fixed guide point. Busy backgrounds, fine hair or objects moving away from that point may leave gaps or flicker. Check the entire clip before sharing.

**Video-only WebM.** You can leave the volume up when exporting a video-only WebM to MP4 if CoreCut can confirm the track list. When the list is incomplete or includes audio, CoreCut still tries to decode the sound. To check both paths, run `node --test mobile/tests/webm-audio.test.mjs` from the repository root. Both tests should pass.

<p align="center">
  <a href="assets/subject.png"><img src="assets/subject.png" width="260" alt="Subject controls with a foreground selection and adjustable X and Y position." /></a>
  <a href="assets/subject-video.png"><img src="assets/subject-video.png" width="260" alt="A moving orange circle against the new charcoal background. The filmstrip shows the original blue background." /></a><br />
  <sub>Keep one object and replace the surrounding color. The original footage stays in the filmstrip.</sub>
</p>

<p align="center">
  <a href="assets/crop.png"><img src="assets/crop.png" width="250" alt="Crop with a left edge trim and three degrees of straightening." /></a>
  <a href="assets/retouch.png"><img src="assets/retouch.png" width="250" alt="Retouch with Warmth and Sharpness adjusted." /></a>
  <a href="assets/key-color.png"><img src="assets/key-color.png" width="250" alt="The selected yellow is replaced by charcoal. Save transparent PNG is below the feather slider." /></a><br />
  <sub>Adjust the picture, sample a color and compare the cutout before saving.</sub>
</p>

### Caption the edited audio

**In this source build, pending release.** Open a clip with dialogue or add a soundtrack, then choose **Captions → Auto captions**. In the wide editor, **Transcript → Transcribe** opens the same controls.

1. Select **Mix**, **Video** or **Audio**. Audio is available when there is a separate soundtrack.
2. Choose **Whisper Base · Multilingual**. Pick a spoken language such as **Filipino / Tagalog**, or choose **Detect language**. Use an explicit language when an introduction is short or noisy.
3. Choose **Generate captions**. Check the editable lines and timings, clear any unwanted lines and choose **Add captions**. Open a caption under **Text** to adjust the timing. Cancel before applying to leave your draft unchanged.

Whisper Base runs locally in a worker on devices with WebAssembly SIMD, Web Audio and secure hashing. It offers 99 language choices. Accuracy depends on the language and recording. Check names, numbers and pauses, especially in overlapping speech. The five-minute edit limit and existing audio memory limits still apply.

The Android app and offline ZIP include the model. The hosted editor requests about 60 MB from its own site on the first Whisper run. It checks the model and runtime before use and keeps a local copy of the model when browser storage permits. Clearing browser data or storage eviction can require another download. Audio stays on this device.

For lighter English transcription, select **Vosk · Fast English** on a compatible device. **Installed language pack** uses a browser recognizer only when local processing is available. If the device cannot mix audio or run a local model, type the words or import SRT.

[Whisper notices](www/whisper-license.txt) · [Rebuild Whisper](prepare-whisper.py) · [Vosk notices](www/speech-license.txt) · [Rebuild Vosk](prepare-speech.py) · [Interface font license](www/inter-license.txt)

<p align="center">
  <a href="assets/auto-captions.png"><img src="assets/auto-captions.png" width="268" alt="Auto captions with Whisper Base, the selected spoken language and a choice of sources." /></a>
  <a href="assets/whisper-review.png"><img src="assets/whisper-review.png" width="268" alt="Editable lines from a synthetic English narration with a pause between sentences" /></a>
  <a href="assets/caption-segments.png"><img src="assets/caption-segments.png" width="268" alt="Two orange segments and an editable word under the playhead." /></a><br />
  <sub>Review the captions and apply them as editable timeline segments. Select Spotlight to show one word at a time.</sub>
</p>

## Move an edit between devices

Use a **.cctouch** backup to keep the timeline editable. Try this with **Edit → Try a sample** and make one adjustment to Golden hour.

1. In the editor, choose **Export → Back up project**. Enter the same unique passphrase twice, using 12 to 160 characters. Choose **Create encrypted file → Save to device**. Keep the passphrase separately. CoreCut cannot recover it.
2. Transfer the file directly with a cable or a nearby sharing tool, or put it in a cloud drive you control. On Android, look in **Downloads → CoreCut**. When the browser offers **Share…**, you can also send the file straight to a supported destination.
3. On the other device, open CoreCut Mobile and choose **Me → Restore backup → Choose backup**. Select the file, enter its passphrase and tap **Open as a copy**. For the sample, look for **Copy of Golden hour**. Close the editor, reopen the copy from **Library** and check your adjustment before removing anything from the first device.

<p align="center">
  <a href="assets/backup.png"><img src="assets/backup.png" width="295" alt="Back up project asks for a passphrase and confirmation before creating an encrypted file." /></a>
  <a href="assets/restore-backup.png"><img src="assets/restore-backup.png" width="295" alt="Move a project explains how to transfer the file and offers Choose backup on the receiving device." /></a><br />
  <sub>Save an encrypted copy on one device, then choose that file on the other device to resume editing.</sub>
</p>

**Each copy is independent.** CoreCut Mobile has no automatic cloud sync. Make a new backup to move later edits. The file includes the current edit, titles, audio bed, overlay and **full original media**, including trimmed footage. Undo history, Library favorites, saved layout presets and device settings stay behind. Share a rendered video instead if someone should only see the finished cut.

Backups support up to 32 clips, 4,000 text or caption items and 128 MB for the project and media combined. Trimming clips leaves their original file sizes unchanged. Use HTTPS, the local server below or the Android app. The receiving device needs enough space for another copy and support for the original media formats. For larger edits, keep the source files and export a viewing copy.

## Organize your Library

- Search by project name from **Edit** or **Library**. Use the sort button to order by date, name, duration or media size. The top-right menu switches between grid and list.
- **Recent** shows edits from the last seven days. The type filters show video projects, photo projects or edits with multiple clips. Older drafts can lack size and type information until you edit and save them again. The listed size counts the project's source media, so an exported file can have a different size.
- Open the menu next to a project to **Rename** it or **Add to Favorites**. Tap **Select** to organize several projects together. **Select all** applies to the visible results.
- **Move to Trash** keeps a recoverable copy and continues to use storage. Open **Library → Trash** and choose **Restore project** from the item's menu to bring it back. **Delete permanently** removes the draft and its stored media copies after confirmation. Original files and saved exports stay where you put them.

**Editing in two windows?** If the saved project changes or disappears elsewhere, choose **Save as copy** to keep your edits under a new name. **Keep editing** leaves them unsaved in that window. Use **Back to projects** to see the choices again. **Discard unsaved edits** drops your local changes. If one item in a Library selection changed elsewhere, CoreCut Mobile cancels the entire action. Choose **Review Library** and select the projects again.

<a id="move-a-capcut-edit-into-touch"></a>

## Move a CapCut edit into CoreCut Mobile

**Try Bay walk.** Save the [example draft](examples/bay-walk.json) and [sample photo](www/sample.jpg) to your device. Keep the photo named <code>sample.jpg</code>. Following the steps below creates a four-second portrait project with two clips and one editable title.

1. Open **Edit → Import from CapCut**. On a browser with folder access choose **Choose project folder**. For the example, place the two files in one folder and rename the example draft to <code>draft_content.json</code>. On other devices choose **Choose project files** and select the draft and media together. The draft must be a readable <code>draft_content.json</code> or <code>draft_info.json</code> under 12 MB. For other filenames such as <code>bay-walk.json</code> use **Choose draft JSON**.
2. Check the clip count, duration, format and warnings. Choose **Import matched files** when available, or **Link media and import** and select the original files listed, all at once. Repeated clips need just one copy of a file. If two different sources share a filename, CoreCut Mobile stops before linking them. Give the media unique names and relink them in a copy of the source project, or use an exported video.
3. Check the new project in the editor, then close it and reopen it from **Library**. Verify timing, sound and framing. **Masks and privacy blurs do not transfer.** Check the full export before sharing and keep the original draft.

CoreCut Mobile reads one continuous main track of up to 32 photos or video cuts, constant speeds from 0.25× to 4×, basic transforms, clip levels and up to 1,000 plain text or caption items. Additional audio and overlay tracks, compound edits, advanced text styles, effects, transitions, keyframes and speed curves are unsupported. Position and scale are approximate. For encrypted drafts, gaps or complex edits, choose **Use exported video**. That route gives you a flat clip. Import subtitles separately under **Captions → Import SRT**.

<p align="center">
  <a href="assets/import.png"><img src="assets/import.png" width="295" alt="The browser offers a project folder, a draft file or an exported video." /></a>
  <a href="assets/review.png"><img src="assets/review.png" width="295" alt="Review import shows two clips, a title and a local file match for Bay walk." /></a>
  <a href="assets/duplicate-source.png"><img src="assets/duplicate-source.png" width="295" alt="A filename conflict stops the import and offers another draft or an exported video." /></a>
  <a href="assets/effects.png"><img src="assets/effects.png" width="250" alt="City bokeh selected with intensity at 50 percent." /></a><br />
  <sub>Review a sample edit, see how to resolve a filename conflict, or adjust an effect after importing.</sub>
</p>

Use **Keyframe** for linear, smooth or eased pan and zoom. Splitting an animated clip preserves its position at the cut. **Transitions** controls the entrance duration. **Effects** adds an adjustable vignette, color wash, matte or letterbox. Text controls include horizontal placement and fading. System reduced motion turns off interface animation separately from the animations in your video.

## Set up this device

Open **Me** for Favorites, recent edits and backups. **Edit profile** changes a local display name. Under **Settings**, choose a preview quality, set the frame format for **New video** and decide whether to show recent projects on Edit. **Add closing title** is off initially. When enabled it adds an editable title over the last second of a new video. Existing projects, photos and templates stay unchanged.

<p align="center">
  <a href="assets/me.png"><img src="assets/me.png" width="285" alt="The sample River Films profile links to one project, favorites and recent edits." /></a>
  <a href="assets/preferences.png"><img src="assets/preferences.png" width="285" alt="Settings groups the local profile, preview quality, video format and recent project switches." /></a><br />
  <sub>Set defaults for new projects. Reset preferences leaves drafts and saved layouts intact.</sub>
</p>

## Review an error report

1. Open **Me → Settings → Error log**. After an export failure you can also open **Error log** directly. Select **Review** beside a task.
2. Check the draft. Only the error category, platform and current version appear alongside fixed instructions. The time and count stay on this device.
3. **Open GitHub draft** sends the displayed text to GitHub and opens the issue form. Check for duplicates, add steps with fictional examples and submit only if you want a public issue under your GitHub account. For sensitive issues, use [private reporting](../SECURITY.md).

<p align="center">
  <a href="assets/error-history.png"><img src="assets/error-history.png" width="285" alt="Two simulated editor errors appear together with a Review button and the most recent time." /></a>
  <a href="assets/error-report.png"><img src="assets/error-report.png" width="285" alt="Report preview for a simulated editor error with the error code, platform and version. Open GitHub draft and Back to log are available." /></a><br />
  <sub>Review a grouped error and see the draft before leaving the editor. These examples use simulated failures.</sub>
</p>

**Clear error log** removes the local entries after confirmation. Your drafts and any submitted GitHub issues are unaffected. If device storage is blocked, new errors last only until you close or reload the page. A crash that stops the browser or Android process may leave no entry.

## Install the preview

| Device | How to start |
| --- | --- |
| iPhone and iPad | Open [CoreCut Mobile](https://gilboyjohn.github.io/CoreCut/) in Safari, tap Share and choose **Add to Home Screen**. Enable **Open as Web App** if offered. |
| Mac | Open the same link. In a supported Safari version use **File → Add to Dock**, or install from Chrome. |
| Linux | Open the same link in a current browser. Chrome and Chromium can install it through their app menu on supported distributions. |
| Android | Install from Chrome, or get the [signed Android preview](https://github.com/GilboyJohn/CoreCut/releases/download/touch-v0.1.20/CoreCut-Mobile-0.1.20-Android.apk) for Android 10 or later. Use an up-to-date Android System WebView. |
| Windows | Open the web editor or build the [Rust desktop editor](../README.md#build-on-windows). |

Install before importing important footage. Browsers, installed web apps and the Android package can use separate storage. The Android app uses the system file picker and requests no camera, microphone or broad media-library permissions. The standalone Android updater uses the network for release files. [Review how updates work](PRIVACY.md#android-updates). **Save to device** writes completed exports and backups to **Downloads → CoreCut**. Wait for the saved message before closing the app. If a save times out, check Downloads before trying again.

The APK signature identifies Android updates. Windows checks publisher identity separately for desktop executables. A Windows **Unknown publisher** warning applies to the desktop download. The CoreCut Mobile web editor requires no Windows installer.

<a id="update-touch"></a>

### Update CoreCut Mobile

<p align="center">
  <a href="assets/android-home.png"><img src="assets/android-home.png" width="245" alt="The earlier Android preview shows the winter scene on Edit and the creation buttons above the tool grid." /></a>
  <a href="assets/android-grid.png"><img src="assets/android-grid.png" width="245" alt="Android 0.1.8 editing a four-photo grid with a four-second timeline." /></a><br />
  <sub>On Android, open Templates and try Split screen · 4. The Edit screen shows a sample project retained after upgrading on Android 13. The grid example was captured on 0.1.8.</sub>
</p>

#### Android from GitHub

Install **0.1.20** directly over the previous CoreCut Mobile preview. Keep the app installed and avoid clearing storage. Open **Library** to check your saved projects. The [checksums](https://github.com/GilboyJohn/CoreCut/releases/download/touch-v0.1.20/SHA256SUMS.txt) cover the Android APK and offline web ZIP.

CoreCut Touch became CoreCut Mobile in 0.1.6. The Android package and browser storage identifiers stay the same in 0.1.20. Keep the app installed and use the same browser profile and site address to access existing drafts. Your `.cctouch` backups still work.

Open **Me**. Choose **Turn on** to check at startup and schedule a daily check, or **No thanks** to stay manual. Android can delay background work. **Me → Settings → Updates** lets you change these choices later.

1. Tap **Check for updates**. A successful check shows the current version or a newer version with the download size and release notes. A failed check shows an error. Editing still works offline.
2. **Auto-download** defaults to unmetered Wi-Fi after you opt in. Choose **Off** for manual downloads or **Any network** to allow mobile data. **Update now** uses the current connection. Cancel a transfer to keep editing. **Later** postpones the prompt for a day.
3. Save your project and return to Home. Tap **Install now**. If Android opens its install permission screen, decide whether to allow this source, then return and tap **Install now** again. You can decline and keep the current app. Android may close the app during replacement. Reopen CoreCut and confirm your project in **Library**.
4. **Install automatically** is off by default. With permission and automatic downloads enabled, CoreCut requests installation only after you have left the editor. Android can still require confirmation. **Update notifications** controls prompts inside CoreCut. **Beta updates** adds an optional earlier testing channel. It never offers a downgrade. **Release history on GitHub** opens the public release list.

<p align="center">
  <a href="assets/android-update-consent.png"><img src="assets/android-update-consent.png" width="274" alt="The Me tab offers automatic checks and Wi-Fi downloads with Turn on and No thanks." /></a><br />
  <sub>Choose how to check for updates without opening a project.</sub>
</p>

<p align="center">
  <a href="assets/mobile-updates.png"><img src="assets/mobile-updates.png" width="290" alt="Android update settings with Wi-Fi downloads selected and automatic installation off." /></a>
  <a href="assets/web-updates.png"><img src="assets/web-updates.png" width="290" alt="Web update settings showing the optional Home reload and update prompts." /></a><br />
  <sub>Check the installed version under Me → Settings → Updates. Android controls installation. The browser can reload on Home after the editor closes.</sub>
</p>

CoreCut verifies the signed release details, size, SHA-256, app identity, higher version code and signing certificate. A failed check cannot replace the installed app. See the [direct release guide](android/release/README.md). The [Play-only build](android/play/README.md) uses Google Play for updates. It is available for local development and has no public Play listing.

#### Web and installed web app

Under **Me → Settings → Updates**, **Reload automatically** is off by default. Turn it on to apply a waiting release on Home with no open project or other CoreCut tabs. **Update notifications** controls the prompt. A manual check still works when prompts are off.

The hosted editor works offline after its first successful download. **Coming from 0.1.1 or earlier?** Open CoreCut online, allow the update to download, then close all its windows and reopen it once. The prompt is available from 0.1.2 onward.

When you return to the editor or reconnect, CoreCut checks for a new release. It waits for the complete download, a saved draft and an idle editor before showing the prompt. Finish playback or export and close any open tool first. Save your work and close older tabs before opening the same project in 0.1.20. Tabs running builds older than 0.1.5 lack conflict checks.

- **Update now** reloads the editor. Close other CoreCut windows if prompted, then try again. CoreCut reopens your saved project when session storage is available. Undo history resets on reload.
- **Later** or Escape lets you keep editing. To bring the prompt back, choose **Me → Settings → Check for updates**. The browser can also apply a waiting release after all CoreCut windows close.
- **Offline web ZIP** users can replace the served files and keep the same browser profile, protocol, host and port to retain their drafts.

<p align="center">
  <a href="assets/update.png"><img src="assets/update.png" width="260" alt="CoreCut update ready dialog over the Golden hour project with Later and Update now buttons." /></a>
  <a href="assets/updates-settings.png"><img src="assets/updates-settings.png" width="260" alt="Web Settings shows Check for updates after the editing preferences." /></a>
  <a href="assets/android-settings.png"><img src="assets/android-settings.png" width="260" alt="Bundled Android Settings page showing the manual CoreCut Mobile releases link." /></a><br />
  <sub>Choose when to reload, check again in web Settings or open GitHub from the Android edition. Local browser tests show the current source in web and simulated Android modes.</sub>
</p>

**Recovering after an interruption.** If Android stops the separate renderer, choose **Open projects**, reopen the most recent saved draft and start the export again. Unsaved work can be lost. On a resource-constrained Android 15 emulator with 16 KB pages and System WebView 124, native WebView crashes closed the app at startup and during an export. Relaunching restored access to the saved drafts. If this keeps happening, update Android System WebView or try the browser edition with a copy of your original media.

## Try a four-second edit

1. On **Edit**, tap **Try a sample** to open Golden hour. Press Play and pause near the middle.
2. Tap the clip and choose **Split**. Tap **Back** in the bottom toolbar. The original four-second clip becomes two clips. Move the playhead onto the second clip and choose **Filters → Vivid**.
3. Choose **Transitions → Wipe → Apply**. Use **Text** to change the title, or import a timed SRT file from **Captions**. Swipe the bottom toolbar to reveal more tools.
4. Tap **Export** and choose a resolution and frame rate. Start the export and keep the app visible. To interrupt it, use the back arrow and choose **Keep exporting** or **Stop export**. Switching away can interrupt the export. The project stays open for another attempt.

<p align="center">
  <a href="../assets/touch-landscape.png"><img src="../assets/touch-landscape.png" alt="Sunset drive in landscape with the five-second portrait preview beside the filmstrip and audio, text and Vignette rows." width="800" /></a><br />
  <sub>Turn the phone sideways to keep the preview and tracks side by side, shown here with the Sunset drive template.</sub>
</p>

### Set output quality or make a GIF

In the updated web editor, leave the tab open during export. If you briefly
switch tabs, MP4 and GIF rendering can resume on the next frame when you
return. A browser that discards the tab cannot resume an export. WebM can
record in real time, so keep it visible. The 0.1.20 Android and offline builds
include the web export recovery fixes.

To check recovery, choose **Try a sample → Export → 480p → Export MP4**.
Switch tabs during rendering, return, then select **Save to device**.
The saved sample should play for four seconds. If H.264 stops producing
frames, CoreCut can retry once from the start using Motion JPEG up to 1080p.
It keeps the soundtrack. A single normal-speed video at full volume starting
at the beginning of the source can reuse decoded audio directly. Audio
processing still has a 320 MiB budget and a 256 MiB limit per source file.

- Tap **Export** or the resolution above the preview. In **Video**, drag the controls or tap a label for 24, 25, 30, 50 or 60 fps and the resolution you need. CoreCut checks a blank frame at your chosen settings before showing an H.264 file size estimate. Drag **Video bitrate** to set a target from 1 to 60 Mbps, or tap **Auto**. Actual sizes vary.
- If the encoder cannot start, **Motion JPEG** is available up to 1080p. It compresses each frame separately. There is no reliable size estimate for this MP4, and the 192 MiB limit still applies. In this mode, any bitrate estimate applies only to **WebM** when offered.
- Choose **4K → 24 → Export** for up to 3840 × 2160, or 2160 × 3840 in portrait. An unsupported H.264 encoder disables high resolutions. Try 1080p or 720p if your device runs short of memory.
- For smoother movement, try **Optical flow** at 1080p or lower. This experimental mode inserts estimated frames between 30 fps frames to produce 60 fps MP4. Check fast motion and edges for artifacts. Switch it off for native frames.
- Choose **GIF**, set 6, 10, 12 or 15 fps and up to ten seconds, then tap **Export → Save to device**. The largest edge is limited to 960 pixels. The estimate uses one preview frame. The file size limit is 48 MiB. The animation loops without audio. A one-second sample at 320 and 10 fps produces ten portrait frames at 320 × 568.

<p align="center">
  <a href="assets/uhd.png"><img src="assets/uhd.png" width="280" alt="Portrait 4K H.264 export at 24 fps, 28 Mbps and an estimated 1.7 MiB." /></a>
  <a href="assets/gif.png"><img src="assets/gif.png" width="280" alt="Animated GIF controls with ten frames in a one-second loop." /></a><br />
  <sub>Choose a high-resolution movie or a short silent loop.</sub>
</p>

### Export a silent slideshow

Open **Try a sample** without adding sound. On Android with a supported VP8 encoder, choose **Export → 480 → 30 → Export WebM**. Keep the app visible. CoreCut renders every frame on the project timeline, even when the device needs more time than playback. Choose **Save to device** when the file is ready.

<p align="center">
  <a href="assets/export.png"><img src="assets/export.png" alt="Golden hour at 720p and 30 frames per second shows a 2.2 MiB H.264 estimate." width="300" /></a>
  <a href="assets/motion-jpeg.png"><img src="assets/motion-jpeg.png" alt="Bay walk in Motion JPEG mode shows a 192 MiB MP4 limit and a separate 0.8 MiB estimate for WebM only." width="300" /></a><br />
  <sub>Check the format on the Video tab. The second example shows the fallback when a device advertises H.264 but cannot encode a frame.</sub>
</p>

To check the saved file with FFmpeg, rename it to <code>slideshow.webm</code> and run the command below. A previous Android 15 emulator run decoded 120 frames at 480 × 854 for this four-second sample. Real-time recordings can differ.

~~~sh
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=nb_read_frames:format=duration -of default=nw=1 slideshow.webm
~~~

~~~text
nb_read_frames=120
duration=4.000000
~~~

## Editing and performance

- **New video** accepts up to 32 supported videos or pictures. Select a clip to trim, reorder, duplicate or remove it. Still images start at three seconds outside templates and AutoCut. Choose **Duration** to change a photo’s timing or **Mute clip** to silence a video.
- Use **Transform** to fit or fill, mirror, rotate, scale and position. Set a different end position or scale with **Keyframe**. The editor interpolates between the two values.
- Add text, emoji stickers, a timed image overlay, and one audio bed with a loop switch. Clip and audio bed levels are independent. The editor accepts SRT subtitles up to 1 MB and 1,000 cues.
- **Me → Settings → Preview quality** offers Auto, Economy, Balanced and Sharp. Auto adjusts the preview to the visible picture and lowers resolution if frames keep arriving late. Pause to check detail at the normal preview size. Choose a fixed setting to keep resolution steady. Economy targets 360p at 15 fps for editing. Export resolution is separate.
- MP4 renders the timeline frame by frame and mixes the soundtrack locally. Files are limited to 192 MiB. A Motion JPEG fallback at up to 1080p can be much larger and less widely supported. GIF has a 48 MiB limit. Silent WebM photo projects use frame-by-frame export on supported VP8 devices, with a 96 MB encoded video limit. Other WebM exports can use real-time recording, which can drop frames.
- Real-time recording stops at 128 MB in the Android app and in browsers reporting 4 GB of device memory or less. Other browsers use a 512 MB limit. Devices can run out of memory sooner. Retry at a lower resolution or with a shorter edit. Check your video before sharing. If video recording is unavailable, save a PNG frame. Browser support for blur varies.

### Preview performance

**Try the 0.1.20 source build.** Open a short video with speech. Choose **Captions → Auto captions**, select **Whisper Base** or **Vosk** for English and tap **Generate captions**. Check the first line, tap **Add captions**, then **Play** immediately. The preview prepares the opening frame while you review the text. Cancelling the review restores the previous picture.

On a long timeline, scroll to a later line and tap its segment. Only nearby caption controls need to be on screen. You can still edit, undo and reopen all the lines. During playback a static line can reuse its rendered pixels. The export draws the original text at the output resolution.

Dragging the timeline while a video is still seeking queues the latest position for each pane. The grid redraws when all its videos are ready. During playback, a still image can stay on screen between changes while the playhead keeps moving.

Try a photo with no motion and add a caption that starts halfway through the clip. Play it from the beginning. The caption should appear on cue while the time advances. You can choose the export resolution independently.

For a repeatable check using synthetic clips, run `node --test mobile/tests/model.test.mjs` from the repository root. The scrubbing test sends 100 positions to two busy video panes and checks that each seeks to only the first and last targets.

Run the following with the [browser test setup](#tests-and-android-builds) and a synthetic English video of at least eight seconds that starts with “Good morning”. The browser test measures the first playback after generation and checks that the speech worker stopped and the preview stays in sync.

~~~sh
node mobile/tests/caption-playback.cjs sample.mp4 whisper
node mobile/tests/caption-playback.cjs sample.mp4 vosk
~~~

### Large libraries, captions and photo exports

These improvements first shipped in 0.1.18.

- Open **Library** with more than 24 projects. The first 24 appear while the rest load in batches. Search and **Select all** cover every matching project, including rows still loading.
- Rename a project with a long transcript. Existing caption buttons stay in place during rename, undo and redo. Editing a cue updates its label and position.
- Export two still photos as a GIF or Motion JPEG. Unchanged frames can reuse the same compressed image. The output keeps its full duration, including captions, motion and transitions. Android saves also reuse temporary buffers as each block is written.
- On an installed web editor, an update checks the previous speech and font packs against the new hashes. Missing or changed packs download again. The first installation still needs the full offline bundle.

Run the following from the repository root using the [browser test setup](#tests-and-android-builds). The checks use an isolated profile and synthetic projects.

~~~sh
node mobile/tests/editor-performance.cjs
node --test mobile/tests/export-stills.test.mjs mobile/tests/offline-reuse.test.mjs
~~~

The browser checks exercise 1,000 captions, a 4,000-segment timeline and 400 projects. The Node tests cover export timing, cancellation, cache integrity and recovery from an interrupted update.

## Scope and privacy

See the [privacy policy](PRIVACY.md) before importing sensitive footage.

This is a separate web and Android editor. Drafts use IndexedDB and contain copies of your selected files. Project drafts do not interchange with the Rust desktop editor. There is no cloud account, AI generation, motion tracking, automatic subject segmentation, shared stock catalog or team sync in this preview. Storage quotas, private browsing and device pressure can prevent saving. Some WebKit stores require a fallback limited to 96 MB of newly imported media per save. If saving fails, export before leaving.

See **Me → About local storage** for a reminder of where your drafts live. Clearing app or site data can erase every draft, including those in Trash. Keep your originals. The web app requests its files from GitHub Pages and processes media on the device. Your browser or OS handles file sharing only when you choose a destination. Avoid putting personal footage in bug reports.

## Run locally

Use Python 3.11 or later, from the repository root.

```sh
python -I -B mobile/version.py --check
python -I -B -m http.server 49627 --directory mobile/www --bind 127.0.0.1
```

Open [the local editor](http://127.0.0.1:49627/) in a current browser. Use HTTPS for any non-loopback host. For the [offline ZIP](https://github.com/GilboyJohn/CoreCut/releases/download/touch-v0.1.20/CoreCut-Mobile-0.1.20-Web.zip), extract it, open a terminal in the folder containing `www` and run the server command with `--directory www`.

### Tests and Android builds

Use Node 24. Run the model tests from the repository root. For the browser tests, make `playwright-core` available to Node, install its matching WebKit browser and set `CHROME` to your Chrome executable. Leave the local editor running on port 49627 and use a second terminal.

~~~sh
node --test mobile/tests/*.test.mjs
node mobile/tests/workbench.cjs
node mobile/tests/editor-library.cjs
node mobile/tests/web-catalog.cjs
node mobile/tests/brand-library.cjs
node mobile/tests/visual-shelf.cjs
node mobile/tests/motion-palette.cjs
node mobile/tests/sound-library.cjs

node mobile/tests/edit-hero.cjs
node mobile/tests/media-picker.cjs
node mobile/tests/creative-workflow.cjs
node mobile/tests/templates.cjs
node mobile/tests/photo-mode.cjs
node mobile/tests/profile.cjs
node mobile/tests/error-log.cjs
node mobile/tests/video-grid.cjs
node mobile/tests/clip-tools.cjs
node mobile/tests/timeline.cjs
node mobile/tests/menu.cjs
node mobile/tests/cutout.cjs
node mobile/tests/conflicts.cjs
node mobile/tests/recovery.cjs
node mobile/tests/browse.cjs
node mobile/tests/migration.cjs
node mobile/tests/updates.cjs
node mobile/tests/editor-performance.cjs
~~~

- [Sound library](tests/sound-library.cjs) checks search, preview, adding or replacing audio, recovery and saved drafts. [Motion palette](tests/motion-palette.cjs) compares effect frames and entrance endpoints at three aspect ratios. Both tests accept an optional screenshot directory.
- [Storyboard editing](tests/web-catalog.cjs) checks sample timing, file selection, appending, saved layouts and Undo. [Local brand library](tests/brand-library.cjs) checks reuse, deletion, storage limits and reopening projects.
- [Materials and brand kits](tests/editor-library.cjs) checks placement, audio replacement, draft recovery, local kits and responsive layouts. [Visual tools](tests/visual-shelf.cjs) checks previews, favorites, dragging, intensity and export.
- [Wide editor](tests/workbench.cjs) loads the local files in an isolated browser profile. It checks all eleven tool panels, edits, captions, reopening a draft, layout switching and PNG export. Set `TOUCH_WEBKIT=1` for WebKit.

- [Edit banner](tests/edit-hero.cjs) checks swipes, keyboard navigation, pause, reduced motion, the pinned toolbar and the sample. It starts its own IPv6 loopback server. Set `TOUCH_WEBKIT=1` to run it in WebKit.
- [Photo editing](tests/photo-mode.cjs) checks still tools, PNG pixels, draft recovery and the switch to video. [Profile](tests/profile.cjs) checks preferences, multiple tabs, storage failures and resetting without losing drafts.
- [Templates](tests/templates.cjs) checks launch, reduced motion, grid edits, undo, reopening, layout import and removal. It uses local samples only. Set `TOUCH_WEBKIT=1` to run it in WebKit.
- [Conflicts](tests/conflicts.cjs) opens a legacy draft in two isolated WebKit tabs sharing a temporary profile. It checks concurrent saves, copy recovery, undo and redo, bulk rollback, Trash, restore and permanent deletion. It serves app files from the checkout and uses no personal drafts.
- [Recovery](tests/recovery.cjs) compares the enhanced sample with its original, tests undo and redo, downloads an encrypted backup, retries a wrong passphrase and reopens the restored edit in a second browser profile. This checks the file workflow independently of a physical device or cloud provider.
- [Browse](tests/browse.cjs) creates five template drafts, checks search, favorites, restore and permanent deletion, then verifies the five tabs at six viewport widths. [Migration](tests/migration.cjs) checks local linking, ambiguous filenames and the slow-loading Library. Set `TOUCH_WEBKIT=1` to run Recovery, Browse and Migration in WebKit. The export progress check in Browse runs in Chromium.
- [Video panes](tests/video-grid.cjs) uses Chrome with VP8 encoding to generate two short clips from bundled artwork. It checks playback sync, sound selection, replacement, trimming, undo, encrypted restore and motion in both panes of a decoded export.
- [Timeline](tests/timeline.cjs) uses Chrome touch events and generated video to check pinch, dragging both edges at 2× speed, cancellation, undo and reopen. [Menu](tests/menu.cjs) checks keyboard access and reuse of controls. [Cutout](tests/cutout.cjs) checks subject selection, transparent PNG output and video frames in Chrome.
- [Clip tools](tests/clip-tools.cjs) tests selection, edits, keyboard access, reopening a draft and simulated screen insets. Set `TOUCH_WEBKIT=1` for WebKit. Chrome also checks volume and speed on a generated video when VP8 encoding is available.
- [Updates](tests/updates.cjs) starts a separate loopback server and tests the prompt, multiple windows, draft recovery, offline reload and rejection of mismatched assets. Set TOUCH_IPV6=1 to use IPv6 loopback for this test.
- [Whisper](tests/whisper.cjs) runs the actual model in Chromium. Make a short synthetic WAV that starts with “Good morning” in the first second, under 2 MiB. With Playwright Core installed and `CHROME` set, run `node mobile/tests/whisper.cjs example.wav`. It checks engine switching, corrected text on the timeline and a second transcription after going offline. Expect one model request. Set `TOUCH_IPV6=1` for IPv6 loopback.
- [Output](tests/output.cjs) checks editing, reopening, local import, GIF, UHD availability, a simulated encoder failure and Motion JPEG size guidance, interpolation and the caption availability screen using bundled media. Run <code>node mobile/tests/output.cjs</code> with Playwright Core installed and the Chrome path set in <code>CHROME</code>. Set <code>TOUCH_WEBKIT=1</code> to use WebKit.
- For the [full editor test](tests/browser.cjs), put a synthetic two-second H.264/AAC `clip.mp4` and a three-second `tone.wav` in a dedicated private folder. Run `node mobile/tests/browser.cjs <directory>` with that folder’s path. It writes screenshots and the rendered video there. Use a separate output folder for Browse screenshots to avoid overwriting captures with the same names.

After changing any web app files, run `python -I -B mobile/version.py` to refresh the offline revision, then rerun `python -I -B mobile/version.py --check`.

Build an unsigned Android package from a JDK 21 and an Android SDK with platform `android-37.0` and build tools `36.0.0`. The script verifies every asset in the package. Keep output files and signing materials outside this checkout.

```sh
python -I -B mobile/android/build.py --sdk /path/to/sdk --jdk /path/to/jdk --out /path/to/new/CoreCut-Mobile.apk
```

For a signed build, provide `--key /private/path/keystore.p12` with a `touch` alias and supply `CORECUT_STORE_PASS` through a private environment. You need your own application ID and signing identity to distribute a fork. Do not commit credentials.

## Help, attribution and licensing

**[Gilbert John Maskarino](https://github.com/GilboyJohn)** maintains CoreCut. In 0.1.20, open **Me → Settings → Credits and licenses** to see the maintainer, the original Concat authors and the sample photo credit. In a browser, choose the name to open the GitHub profile or **Source and license** to inspect the code. The previous 0.1.14 APK and offline ZIP call this menu **Open source software**.

<p align="center">
  <a href="assets/credits.png"><img src="assets/credits.png" width="300" alt="Credits and licenses names Gilbert John Maskarino as CoreCut project maintainer above the original author and photo credits." /></a><br />
  <sub>Open the credits in Settings to find the maintainer and source links.</sub>
</p>

Use [issues](https://github.com/GilboyJohn/CoreCut/issues/new/choose) for repeatable bugs and [private security reporting](../SECURITY.md) for vulnerabilities. Follow the [contributing guide](../CONTRIBUTING.md). The editor is [AGPL-3.0-or-later](../LICENSE).

The [winter banner artwork](www/winter.webp), [first six stills](www/stories.jpg), [twelve gallery scenes](www/scenes.webp), [twelve additional pictures](www/places.webp) and [six illustrated avatars](www/avatars.webp) were generated for CoreCut. They use no people or assets from the design references. Golden hour and the Bay walk exercise use the desktop editor’s [photograph by Sou Jest](https://unsplash.com/photos/2v921tlqdXE) under the Unsplash License. See the [project credits](../NOTICE.md) and [component notices](../THIRD_PARTY_NOTICES.md).
