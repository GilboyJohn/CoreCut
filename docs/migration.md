# Bring a local CapCut edit into CoreCut

The title and transition improvements below are in the Windows source build. Older installers may render the same draft differently. A previously imported CoreCut project keeps its current edits. To try a newer importer, convert the original CapCut draft again.

## Choose the draft

1. Save the edit in CapCut. Keep its source files and any local cache used by the project available.
2. Set a CoreCut project location outside the CapCut draft folders. On Home, choose **Import latest draft**. CoreCut checks the standard location and the dedicated local `com.lveditor.draft` folder configured in CapCut. It checks up to 128 recent drafts within a combined 256 MiB JSON budget. If the latest save cannot be read, check the project name and the fallback notice before editing.
3. For a particular version, choose **Import from CapCut** and select the original draft folder. No upload is needed. For a practice run, choose [Harbor](../examples/migration/Harbor). Expect a four-second 1280 × 720 project with a title and a caption from one to three seconds.
4. Open **Import report.txt** beside the new project. If a project with the same name already exists, the new copy gets a number. Check each tab against its original, then transfer any edits made since your previous import. Keep the older copy until you have checked the result.

## Find a missing effect or sound

The Windows source build lists saved placements and review notes in **Import report.txt**. Count tracks from the bottom of the imported timeline. The last three time digits are milliseconds. A time marks the start of the clip, so check both ends for transitions. Some clips can fail before CoreCut knows where to put them. Check the summary for those too. A long report keeps the first 4,096 review lines or about 1 MiB and shows how many more were omitted.

| What to check | What CoreCut keeps | What to do |
| --- | --- | --- |
| Sound effects | Local recordings, placement names, gain, trims, speed and fades. The importer checks draft sound references and matching archive copies when available. | Keep linked media accessible. If a sound has no local recording, a silent slot can preserve the timing. Supply an authorized recording before export. |
| Titles | Supported fill, emphasis, size and outline colors for individual ranges. Extra outlines and shadows apply to the whole title. | Open the [three-second example](../examples/migration/Lettering) and compare it with the [rendered sample](../assets/migration-lettering.png). Check any mixed font faces and background alignment. |
| Animation | Compatible moves and loops, timed fades and evenly spaced typewriter or word reveals up to 128 steps. | Check the first and last visible frame. The reveal keeps combined characters together. Source easing and individual letter trajectories may differ. |
| Effects and transitions | Matching local packages, supported sliders, direction and duration. Some resources can be recognized even with translated names. | Check the incoming clip at each cut. If a package or control was unavailable, adjust the local substitute or use an authorized render of that section. |

The report describes the conversion. It does not verify visual or audio identity. Keep the original draft, recordings and a reference export until you have compared the final output. CoreCut does not fetch a vendor catalogue or run code from a draft.

CoreCut links local media. Moving the originals or clearing CapCut's cache can break those links. Cloud-only and encrypted projects need a readable local copy or a rendered reference from their original editor.

For a generated online video cache entry that has no recognizable MP4 header, the Windows source build can link a same-key MP4 from the selected draft’s material folders. Multiple copies must agree byte for byte. CoreCut leaves the cache untouched. Check the import report and play the recovered clip. A file header alone cannot confirm that every frame decodes.

## Check the result

<p align="center">
  <a href="../assets/migration-party-rise.png"><img src="../assets/migration-party-rise.png" width="800" alt="The outlined title Citrus season remains visible as Party Rise covers the cut between two shots."></a><br>
  <sub>To reproduce this example, place two photos end to end, apply Party Rise at the cut and add a title above both. Scrub to the midpoint to see the balloons behind the lettering.</sub>
</p>

- **Timelines.** Check the canvas, frame rate and last visible frame of each tab. Compounds expand into editable tracks, so the number of rows may change.
- **Titles.** Compare the words, timing, size, weight, outline and baseline. Install the original font locally if available. A title shares one font family, outline width and shadow design across its styled ranges. Font substitution and line breaks can change the result.
- **Motion.** Scrub through a nested caption, including its entrance and exit. Compatible Bounce Left entrances use an editable whole-line reveal and motion. The timing of individual letters can differ. Check parent fades and clip opacity together.
- **Transitions.** Balloon Party maps to **Party Rise**. Balloon Wipe maps to **Rising Balloons**. These original animations approximate the source. Matching simultaneous transitions across tracks share one cut. A renderer without the shader may show a crossfade.
- **Masks.** Scrub each masked adjustment from beginning to end. Export a test, then inspect every frame where a subject must be obscured. Correct the geometry or cover the area before sharing if any frame exposes the subject.
- **Sound and finishing.** Compare cuts, retiming, gain and fades against a current reference. Voice processing, fonts, tracking, color and proprietary treatments may need manual work.

An import can finish with every media file present and still differ from its source. For a side-by-side review, export a reference from the same revision of the original draft.

## Compare a camera shot

1. Export a short section from the original editor at the timeline frame rate and resolution. Keep a copy of the original export if you need its exact pixels.
2. Set the CoreCut player to **Full**. Check a few frames around a blink or a hand movement. Match the motion before comparing the brightness of a face or the detail in highlights.
3. Compare both pictures at the same size on the same display. In an SDR project with HLG footage, toggle **Source Grade** in the Windows source build and adjust **HLG to SDR match** on the camera clip. Leave already graded SDR exports unchanged.

An exported reference includes the finished picture and sound. You can import it into a separate timeline for comparison. Its titles and effects are part of the picture. Keep the editable timelines for changes. Encoding a new video can alter pixel values.

## Test the importer

From `src`, run the synthetic regressions with the [desktop build dependencies](../README.md) installed.

```sh
cargo test -p corecut-host --lib capcut::regression
```

On a machine with a working graphics adapter, set `CORECUT_REQUIRE_GPU=1` to require the moving-mask check. It saves and reopens a checkerboard project and verifies that the blur follows the mask while uncovered pixels retain their contrast.

Run `cargo test -p corecut-media --lib preview_holds_late_camera_frames_like_paced_export` to check a 10 ms camera delay. The preview should hold the preceding picture, then agree with export when the camera returns to its normal timing.
