# SPDX-License-Identifier: AGPL-3.0-or-later
"""Assemble an isolated Windows folder from known inputs. No network operations."""
from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
ENGINE = 'CoreCut.exe'
RUNTIME = ('onnxruntime.dll', 'onnxruntime_providers_shared.dll')
FFMPEG = ('avcodec-62.dll', 'avdevice-62.dll', 'avfilter-11.dll', 'avformat-62.dll',
          'avutil-60.dll', 'swresample-6.dll', 'swscale-9.dll')
NOTICE = ('LICENSE', 'NOTICE.md', 'THIRD_PARTY_NOTICES.md')
README = """CoreCut | Windows development build 0.2.14

Double-click CoreCut.exe. Keep the portable folder and all nine
runtime DLLs beside the program. The folder must be writable.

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

CoreCut includes 50 original transitions, 50 original video effects and
153 synthetic sounds. Optional model downloads require a connection.
Source and contributions: https://github.com/GilboyJohn/CoreCut
Copyright 2026 Jareer Abdullah and contributors. Modified 2026-12-27.
No warranty. You can modify and redistribute under AGPL-3.0-or-later.

Projects are real files. Keep backups and choose a separate folder for
test projects. Only local application data and preferences are isolated.
Keep this folder private once used. Its portable data can contain paths,
recent projects, saved settings or account information.

For license details see LICENSE, NOTICE.md, THIRD_PARTY_NOTICES.md and FFmpeg-LICENSE.txt.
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


def assemble(engine: Path, onnx: Path, ffmpeg: Path, output: Path):
    if not output.is_absolute() or output.exists() or output.is_symlink():
        raise ValueError('Choose a new absolute output folder')
    if output.resolve().is_relative_to(ROOT):
        raise ValueError('Keep portable settings and media outside the checkout')
    files = [(engine, ENGINE)]
    files += [(onnx / name, name) for name in RUNTIME]
    files += [(ffmpeg / 'bin' / name, name) for name in FFMPEG]
    files += [(ROOT / name, name) for name in NOTICE]
    files.append((ffmpeg / 'LICENSE.txt', 'FFmpeg-LICENSE.txt'))
    for source, name in files:
        if not source.is_file() or source.is_symlink() or not source.stat().st_size:
            raise FileNotFoundError(f'Missing or invalid input for {name}')
    # Never clone a used portable directory. Generate only the intended items.
    import make_library
    output.mkdir()
    for source, name in files:
        copy_checked(source, output / name)
    items = make_library.build(output / 'portable')
    if len(items) != 253:
        raise ValueError('Library did not pass the inventory check')
    with (output / 'README.txt').open('x', encoding='utf-8') as note:
        note.write(README)
    print(f'Verified {len(files)} inputs and {len(items)} library entries in {output}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ('engine', 'onnx', 'ffmpeg', 'output'):
        parser.add_argument('--' + arg, required=True, type=Path)
    args = parser.parse_args()
    if sys.platform != 'win32':
        parser.error('A Windows development environment is required.')
    assemble(**vars(args))


if __name__ == '__main__':
    main()
