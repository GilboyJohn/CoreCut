# Source and attribution

## CoreCut maintainer

**[Gilbert John Maskarino](https://github.com/GilboyJohn)** maintains the Windows
editor and the CoreCut Mobile preview for Android and the web. See
[his work on CoreCut](https://github.com/GilboyJohn/CoreCut/commits/main/?author=GilboyJohn)
and the [project contributors](https://github.com/GilboyJohn/CoreCut/graphs/contributors).

## Original editor

CoreCut is an independently maintained, modified edition of
[Concat](https://github.com/jub0t/Concat) by Jareer Abdullah and contributors.
Copyright © 2026 Jareer Abdullah and contributors. Additional changes © 2026
CoreCut contributors. The authors of the original editor do not maintain or
endorse this distribution. Their trademarks remain theirs.

## Changes dated 27 December 2026

The modifications apply across this source tree. They include new application
artwork and naming, Rust package names, storage and project identifiers, the
desktop shell and preferences, template and editing workflows, changes to
export sizing, an offline effects and sound library, model download sources,
removal of upstream service dependencies, direct project sharing, a Windows
installer and portable package, native diagnostic path changes, tests and
contribution documentation. Original file notices remain in place.

## CoreCut Mobile preview changes dated 27 December 2026

This release adds a separate mobile web editor, an offline Android shell,
a Windows update launcher and desktop performance defaults. The sample
image and app icon come from the desktop project. See the
[CoreCut Mobile credits](mobile/README.md#help-attribution-and-licensing).

## Windows changes dated 29 December 2026

CoreCut 0.2.19 changes how the Windows editor resizes its timeline and
rendering surface, schedules effect previews, recovers a detached player,
imports shape-mask keyframes and confirms completed exports.

CoreCut 0.2.20 adds stereo level meters beside the player time, centered
timeline scrolling, track and clip menus, and template previews on hover.
It updates how the editor finds and imports local CapCut drafts. Share &
Sync now checks linked media in batches to detect replacements that keep
the same file size and modification time.

## Windows changes dated 30 December 2026

CoreCut 0.2.21 reduces work when preparing upcoming video frames and
compositing aligned images in the software preview. Setup detects earlier
installations and supports in-place upgrades with a backup. CoreCut
can import compatible local CapCut shortcut profiles.

## Copying and source

The editor is free software under the [GNU Affero General Public License,
version 3 or any later version](LICENSE). You may redistribute and modify it
under those terms. It comes **without any warranty**, including the implied
warranties of merchantability and fitness for a particular purpose.

The [source repository](https://github.com/GilboyJohn/CoreCut) contains the
desktop sources, local dependency patches, build instructions and asset
generators. Use the same revision as your build. See the
[third-party notices](THIRD_PARTY_NOTICES.md) and the licenses alongside the
included components for their authors and separate terms.

## New sound bank

The [CC0 dedication](studio/AUDIO-LICENSE.md) covers the 1,664 rendered audio clips identified in the sound index. The source code, earlier sounds, sample images and imported media keep their respective terms.

The [bundled title fonts](mobile/www/title-fonts.txt) retain the notices and SIL Open Font Licenses supplied by their authors. They are separate from the audio dedication.
