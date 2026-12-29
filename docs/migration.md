# Bring a local CapCut edit into CoreCut

These steps describe CoreCut 0.2.20 for Windows. A previously imported CoreCut project keeps its current edits. To try a newer importer, convert the original CapCut draft again.

## Choose the draft

1. Save the edit in CapCut. Keep its source files and any local cache used by the project available.
2. Set a CoreCut project location outside the CapCut draft folders. On Home, choose **Import latest draft**. CoreCut checks the standard location and the dedicated local `com.lveditor.draft` folder configured in CapCut. It checks up to 128 recent drafts within a combined 256 MiB JSON budget. If the latest save cannot be read, check the project name and the fallback notice before editing.
3. For a particular version, choose **Import from CapCut** and select the original draft folder. No upload is needed. For a practice run, choose [Harbor](../examples/migration/Harbor). Expect a four-second 1280 × 720 project with a title and a caption from one to three seconds.
4. Open **Import report.txt** beside the new project. If a project with the same name already exists, the new copy gets a number. Check each tab against its original, then transfer any edits made since your previous import. Keep the older copy until you have checked the result.

CoreCut links local media. Moving the originals or clearing CapCut's cache can break those links. Cloud-only and encrypted projects need a readable local copy or a rendered reference from their original editor.

## Check the result

<p align="center">
  <a href="../assets/migration-balloons.jpg"><img src="../assets/migration-balloons.jpg" width="800" alt="Three rows of colorful balloons moving up through a cut in CoreCut’s effect preview"></a><br>
  <sub>Import a compatible balloon cut to see Rising Balloons. This frame comes from the desktop effect renderer with the <a href="../THIRD_PARTY_NOTICES.md">bundled preview photo</a>.</sub>
</p>

| Check | What to look for |
| --- | --- |
| Timelines | Check the canvas, frame rate and last visible frame of each tab. Compounds expand into editable tracks, so the number of rows may change. |
| Motion | Inspect trimmed opacity keys and linked horizontal and vertical scale changes. Bounce entrances become editable horizontal position keys. |
| Transitions | Balloon cuts use **Rising Balloons**, an original CoreCut animation. A renderer without the shader may show a crossfade. |
| Masks | Scrub each masked adjustment from beginning to end. Export a test, then inspect every frame where a subject must be obscured. Correct the geometry or cover the area before sharing if any frame exposes the subject. |
| Sound and finishing | Compare cuts, retiming, gain and fades against a current reference. Voice processing, fonts, tracking, color and proprietary treatments may need manual work. |

An import can finish with every media file present and still differ from its source. For a side-by-side review, export a reference from the same revision of the original draft.

## Test the importer

From `src`, run the synthetic regressions with the [desktop build dependencies](../README.md) installed.

```sh
cargo test -p corecut-host --lib capcut::regression
```

On a machine with a working graphics adapter, set `CORECUT_REQUIRE_GPU=1` to require the moving-mask check. It saves and reopens a checkerboard project and verifies that the blur follows the mask while uncovered pixels retain their contrast.
