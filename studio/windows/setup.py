# SPDX-License-Identifier: AGPL-3.0-or-later
"""Build and smoke-test the offline Windows setup from a clean portable tree."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
from tempfile import TemporaryDirectory
import tomllib
from zipfile import ZipFile


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
NSIS_SHA256 = 'ba63dffc4410ee89193e1cb5a41989991bd77c61068da17e3156d136b7b0b3d8'
# Leave room for the longest path in the package, including effect folders.
MAX_DIR = 160
ROOT_FILES = {
    'CoreCut.exe', 'LICENSE', 'NOTICE.md', 'THIRD_PARTY_NOTICES.md',
    'FFmpeg-LICENSE.txt', 'README.txt',
    'onnxruntime.dll', 'onnxruntime_providers_shared.dll', 'avcodec-62.dll',
    'avdevice-62.dll', 'avfilter-11.dll', 'avformat-62.dll', 'avutil-60.dll',
    'swresample-6.dll', 'swscale-9.dll',
}


def sha256(path: Path) -> str:
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def check_entry(path: Path):
    info = path.lstat()
    if (stat.S_ISLNK(info.st_mode)
            or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
        raise ValueError(f'Links and redirected paths cannot be packaged: {path.name}')
    return info


def manifest(folder: Path) -> dict[str, str]:
    """Accept only the launch files, generated library and redistribution notices."""
    files = {}

    def collect(directory: Path):
        for entry in directory.iterdir():
            rel = entry.relative_to(folder).as_posix()
            info = check_entry(entry)
            if len(rel) > 90 or not re.fullmatch(r'[A-Za-z0-9._ /+-]+', rel):
                raise ValueError(f'Unsupported path in package: {rel}')
            if stat.S_ISDIR(info.st_mode):
                collect(entry)
            elif stat.S_ISREG(info.st_mode) and info.st_size:
                files[rel] = sha256(entry)
            else:
                raise ValueError(f'Unexpected file type or empty file: {rel}')

    if not stat.S_ISDIR(check_entry(folder).st_mode):
        raise ValueError('Expected a portable folder')
    collect(folder)
    expected = ROOT_FILES | {'portable/sound-effects/library.json'}
    notices = {f for f in files if re.fullmatch(r'licenses/[A-Za-z0-9][A-Za-z0-9._ +\-]{0,75}\.txt', f)}
    if 'licenses/README.txt' not in notices:
        raise ValueError('Redistribution notices missing from licenses/README.txt')
    if any(b'\x00' in (folder / f).read_bytes() for f in notices):
        raise ValueError('Expected plain-text redistribution notices')
    expected.update(notices)
    for kind in ('t', 'v'):
        pattern = rf'portable/effects/studio\.{kind}-[a-z0-9-]+/effect\.toml'
        manifests = [f for f in files if re.fullmatch(pattern, f)]
        if len(manifests) != 50:
            raise ValueError(f'Unexpected effect count for {kind}')
        for item in manifests:
            folder_name = item.rsplit('/', 1)[0]
            for name in ('effect.toml', 'effect.wgsl', 'fixtures.toml'):
                expected.add(f'{folder_name}/{name}')
    index = json.loads((folder / 'portable/sound-effects/library.json').read_text(encoding='utf8'))
    sounds = index['sounds']
    if len(sounds) != 153 or len({s['file'] for s in sounds}) != 153:
        raise ValueError('Expected 153 unique sounds')
    for sound in sounds:
        filename = sound['file']
        path = f'portable/sound-effects/{filename}'
        if (not re.fullmatch(r'studio-[a-z0-9-]+-[a-f0-9]{12}\.wav', filename)
                or files.get(path) != sound['sha256']):
            raise ValueError('Sound manifest mismatch')
        expected.add(path)
    if files.keys() != expected:
        raise ValueError(f'Missing or unexpected package files: {sorted(files.keys() ^ expected)}')
    return files


def require_fresh(path: Path, payload: Path):
    if (not path.is_absolute() or not path.parent.is_dir() or os.path.lexists(path)
            or path.resolve().is_relative_to(ROOT)
            or path.resolve().is_relative_to(payload.resolve())):
        raise ValueError('Choose a new absolute path outside the checkout and the input folder')


def build(payload: Path, nsis: Path, output: Path):
    require_fresh(output, payload)
    with (ROOT / 'src/Cargo.toml').open('rb') as source:
        version = tomllib.load(source)['workspace']['package']['version']
    if not re.fullmatch(r'\d+\.\d+\.\d+', version):
        raise ValueError('Expected a three-part numeric version')
    name = f'CoreCut-{version}-Windows-x64-Setup.exe'
    if output.name != name:
        raise ValueError(f'Expected output filename {name}')
    expected = manifest(payload)
    with TemporaryDirectory(prefix='corecut-build-') as scratch:
        tmp = Path(scratch)
        compiler = tmp / 'nsis.zip'
        shutil.copyfile(nsis, compiler)
        if sha256(compiler) != NSIS_SHA256:
            raise ValueError('Use the original NSIS 3.13 ZIP from the link in README.md')
        with ZipFile(compiler) as archive:
            archive.extractall(tmp)
        shutil.copyfile(ROOT / 'assets/icons/corecut.ico', tmp / 'corecut.ico')
        shutil.copyfile(HERE / 'setup.nsi', tmp / 'setup.nsi')
        # Stage the exact inventory. Never include settings, logs or drafts
        # generated in a previously opened copy of the app.
        for rel, digest in expected.items():
            staged = tmp / 'payload' / rel
            staged.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(payload / rel, staged)
            if sha256(staged) != digest:
                raise ValueError(f'Input changed during staging: {rel}')
        subprocess.run([str(tmp / 'nsis-3.13/makensis.exe'), '/V3', '/WX', '/NOCONFIG',
                        f'/DVERSION={version}', f'/DMAX_DIR={MAX_DIR}', 'setup.nsi'],
                       cwd=tmp, check=True)
        with (tmp / name).open('rb') as source, output.open('xb') as target:
            shutil.copyfileobj(source, target, 1024 * 1024)
        if sha256(tmp / name) != sha256(output):
            raise ValueError('Output copy did not match compiler output')
    print(f'Packed {len(expected)} files. SHA-256 {sha256(output)}  {name}')


def verify(payload: Path, installer: Path, destination: Path):
    require_fresh(destination, payload)
    if (not installer.is_absolute() or not stat.S_ISREG(check_entry(installer).st_mode)
            or len(str(destination)) > MAX_DIR or '..' in destination.parts):
        raise ValueError('Expected a local installer and a short absolute destination')
    expected = manifest(payload)
    # /S skips the entire completion page, including both optional actions.
    # NSIS GetOptions needs /DEST="a path with spaces", without quoting
    # the option name itself. Pass the command line directly, without a shell.
    if '"' in str(destination):
        raise ValueError('Invalid destination')
    command = subprocess.list2cmdline([str(installer), '/S']) + f' /DEST="{destination}"'
    subprocess.run(command, check=True, timeout=300)
    if manifest(destination) != expected:
        raise ValueError('The installed files differ from the approved portable folder')
    retry = subprocess.run(command, timeout=300)
    if retry.returncode != 5 or manifest(destination) != expected:
        raise ValueError('Setup did not safely refuse the existing folder')
    print(f'Verified all {len(expected)} SHA-256 hashes and existing-folder refusal.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    pack = commands.add_parser('build')
    pack.add_argument('--nsis', type=Path, required=True)
    pack.add_argument('--output', type=Path, required=True)
    test = commands.add_parser('verify')
    test.add_argument('--installer', type=Path, required=True)
    test.add_argument('--destination', type=Path, required=True)
    for command in (pack, test):
        command.add_argument('--payload', type=Path, required=True)
    args = parser.parse_args()
    if sys.platform != 'win32':
        parser.error('The setup compiler and smoke test require Windows')
    if args.command == 'build':
        build(args.payload, args.nsis, args.output)
    else:
        verify(args.payload, args.installer, args.destination)


if __name__ == '__main__':
    main()
