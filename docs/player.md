# Keep the picture and sound in view

These controls are in CoreCut 0.2.20 for Windows. The screenshots show the player and timeline components with a fictional project and sample levels.

## Read the time and check both channels

<p align="center">
  <a href="assets/player-meters.png"><img src="assets/player-meters.png" width="740" alt="The player shows 00:00:12:15 out of 00:00:56:27 and two independent level bars beside the time." /></a><br />
  <sub>The left channel is louder. The marks above the bars hold the latest peak on each side.</sub>
</p>

1. Play a clip with sound. The cyan field shows the current time. The time after the slash is the duration.
2. Hover over the two bars to read the left and right peaks in decibels. The bars use the timeline meter feed. The peak holds for 1.5 seconds before it falls.
3. Open the arrow beside the timeline pointer tool. **Hide the level meters** and **Show the level meters** switch both displays together. This setting leaves the mix and export unchanged.

In the normal player, the full readout fits at 320 logical pixels and above. Widen a smaller pane or leave Crop mode to see all three readouts.

## Move around a layered cut

Zoom in until the project extends beyond the timeline. During playback the playhead travels to the middle, then the tracks move underneath it. A project that fits stays in place. The main picture row starts in the vertical center. Scroll vertically to reach higher overlays and lower audio tracks.

<p align="center">
  <a href="assets/track-menu.png"><img src="assets/track-menu.png" width="1000" alt="A right-click menu on the centered picture track shows Lock lane, Hide lane, Mute lane, four height choices and Delete." /></a><br />
  <sub>Right-click the track header to change the whole row. Auto keeps the main picture taller than the overlay and audio tracks.</sub>
</p>

- Right-click a **track header** or click its media icon. Select a height, change visibility, lock the row or mute it. The available controls depend on the track. Use the arrow keys and Enter to choose a command, or Escape to dismiss the menu.
- Choose **Auto** for a 96-pixel main picture row, 72-pixel overlays, 60-pixel audio rows and 34-pixel text rows. These are logical pixels. Drag a row's lower edge to set a custom height.
- Right-click a **clip** for actions on the selection. Depending on the media, you can apply **Mirror**, **Rotate**, **Crop** or **Reverse**. Unlock the track before editing. Scroll inside a long menu to reach more commands.

[Return to the desktop guide](../README.md)
