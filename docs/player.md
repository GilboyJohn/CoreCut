# Keep the picture and sound in view

The player controls are available in CoreCut 0.2.20 for Windows. The title labels and opening layout shown below are in the Windows source build. The examples use a fictional project and sample audio levels.

## Read the time and check both channels

<p align="center">
  <a href="assets/player-meters.png"><img src="assets/player-meters.png" width="740" alt="The player shows 00:00:12:15 out of 00:00:56:27 and two independent level bars beside the time." /></a><br />
  <sub>The left channel is louder. The marks above the bars hold the latest peak on each side.</sub>
</p>

1. Play a clip with sound. The cyan field shows the current time. The time after the slash is the duration.
2. Hover over the two bars to read the left and right peaks in decibels. The bars use the timeline meter feed. The peak holds for 1.5 seconds before it falls.
3. Open the arrow beside the timeline pointer tool. **Hide the level meters** and **Show the level meters** switch both displays together. This setting leaves the mix and export unchanged.

In the normal player, the full readout fits at 320 logical pixels and above. Widen a smaller pane or leave Crop mode to see all three readouts.

## Read titles on the timeline

1. In the Windows source build, add a title. Type **At the** on one line and **harbor** on the next. The clip says **At the harbor**. The player still shows the words on two lines.
2. Edit the second line and choose **Undo** and **Redo**. The strip follows the text you see in the player. A title with no words falls back to its clip name.
3. Zoom in and scroll until the start of the clip is offscreen. The label moves to the visible edge. If the clip is too short for the words, zoom in further.

<p align="center">
  <a href="assets/timeline-text.png"><img src="assets/timeline-text.png" width="1000" alt="At the harbor remains readable at the left edge of the upper track while the second title, Sunday walk, is fully in view." /></a><br />
  <sub>The first clip starts before the visible time range. Its title stays beside the track controls.</sub>
</p>

[Watch the title stay in view as the timeline zooms and scrolls](assets/timeline-zoom.gif) · 7 seconds, 2.7 MiB

## Move around a layered cut

In the Windows source build, look above the editing tools for the timeline name, even with only one tab open. Choose **+** beside the tab to add a timeline. Closing the second tab leaves the first in the same row.

Zoom in until the project extends beyond the timeline. During playback the playhead travels to the middle, then the tracks move underneath it. A project that fits stays in place. Scroll vertically over the track headers or the clips to reach other rows.

In the Windows source build, the main picture starts as close to the vertical center as the other tracks allow. If the tracks fit, you can see every row. For an edit with a few titles and many audio tracks, the top title starts just below the ruler so more sound tracks fit on screen.

<p align="center">
  <a href="assets/timeline-opening.png"><img src="assets/timeline-opening.png" width="1000" alt="Timeline 01 appears above the toolbar. The ruler, two title tracks, video and eight complete audio rows are visible below it." /></a><br />
  <sub>Open a project with several audio tracks. The track buttons line up with their clips from the first frame.</sub>
</p>

<p align="center">
  <a href="assets/track-menu.png"><img src="assets/track-menu.png" width="1000" alt="The picture track menu shows Lock lane, Hide lane, Mute lane, four height choices and Delete. Auto is selected." /></a><br />
  <sub>Choose the track icon or right-click the header. Auto keeps the main picture taller than the overlay and audio tracks.</sub>
</p>

- Right-click a **track header** or click its media icon. Select a height, change visibility, lock the row or mute it. The available controls depend on the track. Use the arrow keys and Enter to choose a command, or Escape to dismiss the menu.
- In the Windows source build after 0.2.21, **Auto** uses 78 logical pixels for the main picture, 54 for overlays, 52 for audio and 26 for text. A two-pixel inset above and below each clip leaves 74 logical pixels for the main picture and 48 for each audio clip.
- To inspect a waveform, drag the bottom edge of its header down. The rows below move together without changing height. Double-click that edge to reset just the resized track. You can also choose **Auto** in the track menu.
- To move an **audio clip**, drag its name strip. To change the level, drag the horizontal line through its waveform up or down.
- Right-click a **clip** for actions on the selection. Depending on the media, you can apply **Mirror**, **Rotate**, **Crop** or **Reverse**. Unlock the track before editing. Scroll inside a long menu to reach more commands.

[Return to the desktop guide](../README.md)
