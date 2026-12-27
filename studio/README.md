# Studio library for CoreCut

This local companion to the Windows development build adds 50 transitions, 50 video effects and 153 synthetic sound effects. The visual packages use CoreCut's format 2 and the sound browser needs the accompanying editor changes. All sounds are offline, stereo 48 kHz, 16-bit PCM WAV files. This is original work. No account or downloaded sound catalog is required.

## Run locally

Open CoreCut.exe from the portable Windows folder. Open an editing project. Search the Transitions page for Heart Opening and add it at the join between two clips. Try Rising Hearts from Effects on one clip. Under Audio, choose Sound effects, type Ribbon swipe, then use the plus to place it at the playhead. Clearing the text and selecting All restores the full list. The editable My sounds library is separate.

Keep the portable folder with the editor. Projects copy the sounds they use. When moving a project to another computer, keep the matching visual packages installed there for predictable renders.

## Rebuild

Run from this directory with Python 3.11+ and NumPy. The tested versions are Python 3.12.4 and NumPy 2.5.5. Use a new absolute output folder.

```powershell
python -B -m unittest discover -v
$pack = Join-Path $env:TEMP ("corecut-pack-" + [guid]::NewGuid())
python -B make_library.py $pack
python -B make_library.py --verify $pack
```

If you have built the CoreCut CLI, run the GPU probes with `corecut-cli check "$pack/effects"`. The 400 probes check reference pixels and transition endpoints for these shaders. They do not compare the output to another editor.

The output has two subfolders. In a clean portable build, place effects and sound-effects directly under the portable folder. Avoid overwriting an existing library or index. To reuse just the sounds in a stock editor, import the WAV files into your own sound library.

## Contributing

Keep identifiers stable, use original or appropriately licensed material, and add tests for new controls and boundary cases. Review generated previews and verify an export in the desktop editor. Avoid including any private media or real projects. The editor's own license and contribution terms remain applicable to editor changes.
