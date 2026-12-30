# Studio library for CoreCut

The source build adds 20 effects and 20 transitions, for a total of 70 of each. The desktop pack includes 1,817 stereo WAVs at 48 kHz and 16 bits per sample. Everything is generated locally without a catalog account.

<p align="center">
  <a href="assets/anamorphic-bloom.jpg"><img src="assets/anamorphic-bloom.jpg" width="188" alt="A soft horizontal light streak." /></a>
  <a href="assets/dolly-warp.jpg"><img src="assets/dolly-warp.jpg" width="188" alt="A curved zoom at the edge of the picture." /></a>
  <a href="assets/liquid-pour.jpg"><img src="assets/liquid-pour.jpg" width="188" alt="A wave reveals the incoming shot." /></a>
  <a href="assets/postcard-flip.jpg"><img src="assets/postcard-flip.jpg" width="188" alt="A rotating rectangular picture crosses the outgoing scene." /></a><br />
  <sub>Actual desktop renderer previews. Anamorphic Bloom and Dolly Warp affect one shot. Liquid Pour and Postcard Flip move between two shots.</sub>
</p>

## Sound rights and format

- The [CC0 bank](AUDIO-LICENSE.md) contains 1,472 synthesized effects. Each of 184 sources has eight actions across 23 families. The latest 192 effects include cartoon props, animal calls and sports impacts. These are synthesized interpretations.
- The 192 four-bar instrumental loops cover 24 styles. The latest 160 have individual melodies, from **Porch Letters** on felt piano to **Tin Comet** in the Chiptune collection. The standalone archive includes tempo in each music filename and a CSV of names, categories, durations, tempo and hashes.
- The desktop pack retains the 153 earlier sounds under their existing terms. Only entries marked CC0-1.0 are included in the standalone audio archive.

## Run locally

Open CoreCut.exe from the portable Windows folder. Open an editing project. Search the Transitions page for Heart Opening and add it at the join between two clips. Try Rising Hearts from Effects on one clip.

Under **Audio**, choose **Sound effects**, search for **Lemon Press** and use the plus button to place the 108 BPM loop at the playhead. Search for **Basketball** to compare a dribble with a free bounce. Clearing the text and selecting All restores the full list. The editable My sounds library is separate.

In a wide browser, open **Audio → Music** and search for **Bossa**. On a phone, choose **Audio → Browse sounds → Library → Music** and select **Bossa**. Preview a cue before adding it. The web editor creates only the selected WAV and plays it once from the start. Replacing an existing soundtrack asks for confirmation.

Keep the portable folder with the editor. Projects copy the sounds they use. When moving a project to another computer, keep the matching visual packages installed there for predictable renders.

## Rebuild

Run from this directory with Python 3.11+, NumPy and Node.js 22.13 or newer. The desktop generator uses the same audio renderer as the browser editor. The tested versions are Python 3.12.4 and NumPy 2.5.5. Use a new absolute output folder.

```powershell
python -B -m unittest discover -v
$pack = Join-Path $env:TEMP ("corecut-pack-" + [guid]::NewGuid())
python -B make_library.py $pack
python -B make_library.py --verify $pack
python -B export_cc0.py "$pack/sound-effects" "$pack-CC0.zip"
```

Expect 1,817 sounds, 70 effects, 70 transitions and 560 GPU probe definitions. The final command creates a separate ZIP with 1,664 WAV files and does not overwrite an existing file. Import **Music/Bossa/Lemon Press - 108 BPM.wav** into your project to try it.

If you have built the CoreCut CLI, run the GPU probes with `corecut-cli check "$pack/effects"`. The 560 probes check reference pixels and transition endpoints for these shaders. They do not compare the output to another editor.

The output has two subfolders. In a clean portable build, place effects and sound-effects directly under the portable folder. Avoid overwriting an existing library or index. To reuse just the sounds in a stock editor, import the WAV files into your own sound library.

## Contributing

Keep identifiers stable, use original or appropriately licensed material, and add tests for new controls and boundary cases. Review generated previews and verify an export in the desktop editor. Avoid including any private media or real projects. The editor's own license and contribution terms remain applicable to editor changes.
