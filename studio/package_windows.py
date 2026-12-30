# SPDX-License-Identifier: AGPL-3.0-or-later
"""Assemble an isolated Windows folder from known inputs. No network operations."""
from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
import re
import shutil
import stat
import sys

ROOT = Path(__file__).resolve().parents[1]
ENGINE = 'CoreCut.exe'
RUNTIME = ('onnxruntime.dll', 'onnxruntime_providers_shared.dll')
FFMPEG = ('avcodec-62.dll', 'avdevice-62.dll', 'avfilter-11.dll', 'avformat-62.dll',
          'avutil-60.dll', 'swresample-6.dll', 'swscale-9.dll')
NOTICE = ('LICENSE', 'NOTICE.md', 'THIRD_PARTY_NOTICES.md')
README = """CoreCut {version} | Windows x64

{release}
Windows may show Unknown publisher for unsigned files. Before opening
the setup file or portable ZIP, compare the full SHA-256 with the entry
for that filename in SHA256SUMS.txt on the matching release page.
Stop if it differs. The checksum alone cannot establish publisher identity.
https://github.com/GilboyJohn/CoreCut/releases/tag/v{version}

Keep Windows protections on. A download does not start setup.
Automatic installation and updater launch require a trusted signature.

Portable edition
Extract the entire ZIP to a new writable folder and open CoreCut.exe.
Keep the portable folder and all nine runtime DLLs beside the program.
This build needs a processor with AVX2. If the Visual C++ runtime is
missing, get the x64 package from https://aka.ms/vc14/vc_redist.x64.exe

Upgrading with Setup
Save your projects, close CoreCut and run the verified installer manually.
On Choose how to install CoreCut, check the earlier installation folder.
For an installed copy, choose Replace the earlier version and keep my data.
Setup keeps the same path and saves the old folder in CoreCut-backup
beside it. For a portable copy, choose Keep both and copy my settings
and portable projects. Keep your old copy until you verify the new one.

English auto captions work offline using Whisper Tiny English. To switch
models, open Settings > General > Transcriber and choose Tiny (English).
Review the words and timing before sharing. The bundled model is from
https://huggingface.co/ggerganov/whisper.cpp/blob/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-tiny.en.bin
under the MIT license in licenses/Whisper-MIT.txt.

A new profile selects preview quality and proxies for your hardware.
Change these in Settings. New profiles also check GitHub for releases
on startup. Turn the check off in Settings if you prefer. The optional
update_windows.py tool is a separate download from the release page.

Create a project or open a copy of a CoreCut project. Click Import, choose a
file, and drag the card to the timeline. Press Space to play. Select a clip
to edit it. Click empty space to see Details, then Modify to change the
project dimensions. In Export, choose a resolution to render a copy at
another size while keeping the aspect ratio.

To continue on another computer, use Share > Send > Start sharing,
then Copy invite. Anyone on the network with this invite can download
all saved edits and linked media, including future saves. Send it privately.
On the same private network, use Share > Receive on the other computer.
Paste the invite, choose a local folder and select Get project. Keep in
sync follows new saves as separate revisions. Open latest opens a copy.
Edits stay local. Keep each group's Media folder with its revisions.
Stop ends the session. The invite expires after one hour.

Right-click a file in Media and check Template slot to make it replaceable.
Choose Menu > File > Save as template. On the home screen, choose Templates
and select Use template. All clips from one source share its replacement.
Unmarked files, fonts, file names and text can be included in a template.

Try Heart Opening between two clips under Transitions. Find Rising Hearts
under Effects. Under Audio, choose Sound effects, search for Ribbon swipe,
and use the plus button to place it. These libraries work offline.

Open Text and search for City Limits. Select the card to add an editable
title, then select its clip to change the words or font. The new title
collection works offline. See licenses/title-fonts.txt for font notices.

CoreCut includes 70 original transitions, 70 original video effects,
1,625 sound effects and 192 instrumental loops. Optional model downloads
require a connection.
The 1,664 WAVs marked CC0-1.0 in portable/sound-effects/library.json use
the CC0 public domain dedication (https://creativecommons.org/publicdomain/zero/1.0/).
This dedication covers only those sounds. Other files retain their existing terms.
Source and contributions: https://github.com/GilboyJohn/CoreCut
Maintained by Gilbert John Maskarino.
Copyright 2026 Jareer Abdullah and contributors. See NOTICE.md for changes.
No warranty. You can modify and redistribute under AGPL-3.0-or-later.

Projects are real files. Keep backups and choose a separate folder for
test projects. Only local application data and preferences are isolated.
Keep this folder private once used. Its portable data can contain paths,
recent projects, saved settings or account information.

See LICENSE, NOTICE.md, THIRD_PARTY_NOTICES.md and FFmpeg-LICENSE.txt.
Official builds include notices under licenses. CoreCut uses FFmpeg
(https://ffmpeg.org/) under the LGPL version 3 or later. The distributed
avformat-62.dll also includes GPL-licensed FFTW through Chromaprint.
See licenses/GPL-3.0.txt and licenses/README.txt for the source links.
Source code, dependency sources, checksums and Windows packages
https://github.com/GilboyJohn/CoreCut/releases
"""


def digest(path: Path) -> bytes:
    with path.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').digest()


def copy_checked(source: Path, target: Path):
    if not source.is_file() or source.is_symlink() or not source.stat().st_size:
        raise ValueError(f'Expected a nonempty regular file: {source.name}')
    target.parent.mkdir(parents=True, exist_ok=True)
    with source.open('rb') as original, target.open('xb') as copy:
        shutil.copyfileobj(original, copy, 1024 * 1024)
    if digest(target) != digest(source):
        raise OSError(f'Copy verification failed: {target.name}')


def license_files(folder: Path) -> list[tuple[Path, str]]:
    """Only accept a flat directory of reviewed, plain-text notices."""
    def redirected(path: Path) -> bool:
        return bool(getattr(path.lstat(), 'st_file_attributes', 0)
                    & stat.FILE_ATTRIBUTE_REPARSE_POINT) or path.is_symlink()

    if redirected(folder) or not folder.is_dir():
        raise ValueError('Choose a regular directory of license notices')
    files = []
    for path in sorted(folder.iterdir()):
        if (redirected(path) or not path.is_file() or not path.stat().st_size
                or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._ +\-]{0,75}\.txt', path.name)
                or b'\x00' in path.read_bytes()):
            raise ValueError(f'Invalid license notice: {path.name}')
        files.append((path, 'licenses/' + path.name))
    if not any(path.name == 'README.txt' for path, _ in files):
        raise ValueError('Include licenses/README.txt with redistribution details')
    return files


def card_files(folder: Path) -> list[tuple[Path, str]]:
    """Require a separate, complete directory of approved factory images."""
    from windows.setup import check_entry, reviewed_cards, sha256
    if not stat.S_ISDIR(check_entry(folder).st_mode):
        raise ValueError('Expected a directory of effect previews')
    cards = reviewed_cards()
    files = []
    for path in sorted(folder.iterdir()):
        name = 'portable/cards/' + path.name
        if (name not in cards or not stat.S_ISREG(check_entry(path).st_mode)
                or sha256(path) != cards[name]):
            raise ValueError(f'Unapproved effect preview: {path.name}')
        files.append((path, name))
    if len(files) != len(cards):
        raise ValueError('Incomplete effect preview directory')
    return files


def caption_files(folder: Path) -> list[tuple[Path, str]]:
    from windows.setup import CAPTION_FILES, check_entry, sha256
    pairs = []
    if not stat.S_ISDIR(check_entry(folder).st_mode):
        raise ValueError('Choose a regular directory of caption resources')
    for name, checksum in CAPTION_FILES.items():
        path = folder / Path(name).name
        if not stat.S_ISREG(check_entry(path).st_mode) or sha256(path) != checksum:
            raise ValueError(f'Invalid offline caption resource: {path.name}')
        pairs.append((path, name))
    return pairs


def assemble(engine: Path, onnx: Path, ffmpeg: Path, output: Path,
             licenses: Path | None = None, cards: Path | None = None):
    if not output.is_absolute() or output.exists() or output.is_symlink():
        raise ValueError('Choose a new absolute output folder')
    if output.resolve().is_relative_to(ROOT):
        raise ValueError('Keep portable settings and media outside the checkout')
    files = [(engine, ENGINE)]
    files += [(onnx / name, name) for name in RUNTIME]
    files += [(ffmpeg / 'bin' / name, name) for name in FFMPEG]
    files += [(ROOT / name, name) for name in NOTICE]
    files.append((ROOT / 'mobile/www/title-fonts.txt', 'licenses/title-fonts.txt'))
    files.append((ffmpeg / 'LICENSE.txt', 'FFmpeg-LICENSE.txt'))
    if licenses is not None:
        files += license_files(licenses)
    files += caption_files(ROOT / 'studio' / 'captions')
    if len({name.casefold() for _, name in files}) != len(files):
        raise ValueError('Duplicate Windows package filename')
    if cards is not None:
        files += card_files(cards)
    for source, name in files:
        if not source.is_file() or source.is_symlink() or not source.stat().st_size:
            raise FileNotFoundError(f'Missing or invalid input for {name}')
    # Never clone a used portable directory. Generate only the intended items.
    import make_library
    output.mkdir()
    # The generator owns creation of portable/. Copy the approved cards afterwards.
    items = make_library.build(output / 'portable')
    if len(items) != 1957:
        raise ValueError('Library did not pass the inventory check')
    for source, name in files:
        copy_checked(source, output / name)
    from windows.setup import CAPTION_FILES, sha256
    if any(sha256(output / name) != checksum for name, checksum in CAPTION_FILES.items()):
        raise ValueError('Offline caption files changed while assembling the package')
    if cards is not None:
        card_files(output / 'portable/cards')
    with (output / 'README.txt').open('x', encoding='utf-8') as note:
        from windows.setup import MANUAL_VERSION, workspace_version
        version = workspace_version()
        release = (f'Manual installation only. CoreCut.exe and the {version} installer are unsigned.'
                   if version == MANUAL_VERSION else 'Check the release notes for signing status.')
        note.write(README.format(version=version, release=release))
    print(f'Verified {len(files)} inputs and {len(items)} library entries in {output}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ('engine', 'onnx', 'ffmpeg', 'output'):
        parser.add_argument('--' + arg, required=True, type=Path)
    parser.add_argument('--licenses', type=Path,
                        help='Directory of reviewed .txt notices for distribution')
    parser.add_argument('--cards', type=Path,
                        help='Separate directory of pinned factory effect previews')
    args = parser.parse_args()
    if sys.platform != 'win32':
        parser.error('A Windows development environment is required.')
    assemble(**vars(args))


if __name__ == '__main__':
    main()
