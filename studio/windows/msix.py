# SPDX-License-Identifier: AGPL-3.0-or-later
"""Build and audit an unsigned x64 MSIX for local review or Microsoft Store submission."""

from __future__ import annotations

import argparse
import hashlib
import json
import mmap
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.parse import unquote
import xml.etree.ElementTree as ET
from zipfile import ZipFile

if __package__:
    from . import setup
else:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import setup


PREVIEW = {
    'Name': 'CoreCut.PrivatePreview',
    'Publisher': 'CN=CoreCut Private Preview',
    'DisplayName': 'CoreCut (Private Preview)',
    'PublisherDisplayName': 'CoreCut Local Test',
}
MICROSOFT = 'CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US'
ICONS = {'Square44x44Logo': 44, 'Square150x150Logo': 150, 'StoreLogo': 50}
PACK_METADATA = {'[Content_Types].xml', 'AppxBlockMap.xml'}


def package_version(version: str) -> str:
    """Reserve the last component for the Store. The first cannot be zero."""
    if not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+', version):
        raise ValueError('Expected a three-part release version')
    major, minor, patch = map(int, version.split('.'))
    if max(major + 1, minor, patch) > 65535:
        raise ValueError('Version is outside the MSIX range')
    return f'{major + 1}.{minor}.{patch}.0'


def read_identity(path: Path | None) -> dict[str, str]:
    if path is None:
        return PREVIEW.copy()
    data = json.loads(path.read_text(encoding='utf-8-sig'))
    if (not isinstance(data, dict) or data.keys() != PREVIEW.keys()
            or any(not isinstance(v, str) or not v.isprintable() or not v.strip()
                   or v != v.strip() or len(v) > 256 for v in data.values())
            or not re.fullmatch(r'[A-Za-z0-9.-]{3,50}', data['Name'])
            or not re.fullmatch(r'CN=\S.*', data['Publisher'])
            or any(data[k].casefold() == PREVIEW[k].casefold() for k in PREVIEW)):
        raise ValueError('Use all four non-preview Partner Center identity fields only')
    return data


def manifest(identity: dict[str, str], version: str) -> bytes:
    root = ET.Element('Package', {
        'xmlns': 'http://schemas.microsoft.com/appx/manifest/foundation/windows10',
        'xmlns:uap': 'http://schemas.microsoft.com/appx/manifest/uap/windows10',
        'xmlns:rescap': 'http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities',
        'IgnorableNamespaces': 'uap rescap',
    })
    ET.SubElement(root, 'Identity', Name=identity['Name'], Publisher=identity['Publisher'],
                  ProcessorArchitecture='x64', Version=package_version(version))
    props = ET.SubElement(root, 'Properties')
    for key in ('DisplayName', 'PublisherDisplayName'):
        ET.SubElement(props, key).text = identity[key]
    ET.SubElement(props, 'Logo').text = r'Assets\StoreLogo.png'
    deps = ET.SubElement(root, 'Dependencies')
    ET.SubElement(deps, 'TargetDeviceFamily', Name='Windows.Desktop',
                  MinVersion='10.0.19041.0', MaxVersionTested='10.0.22621.0')
    ET.SubElement(deps, 'PackageDependency', Name='Microsoft.VCLibs.140.00.UWPDesktop',
                  MinVersion='14.0.33728.0', Publisher=MICROSOFT)
    ET.SubElement(ET.SubElement(root, 'Resources'), 'Resource', Language='en-us')
    app = ET.SubElement(ET.SubElement(root, 'Applications'), 'Application',
                        Id='CoreCut', Executable='CoreCut.exe', EntryPoint='Windows.FullTrustApplication')
    ET.SubElement(app, 'uap:VisualElements', DisplayName=identity['DisplayName'],
                  Description='Edit local video, audio and captions with CoreCut.',
                  BackgroundColor='#12171D', Square150x150Logo=r'Assets\Square150x150Logo.png',
                  Square44x44Logo=r'Assets\Square44x44Logo.png')
    ET.SubElement(ET.SubElement(root, 'Capabilities'), 'rescap:Capability', Name='runFullTrust')
    ET.indent(root)
    return ET.tostring(root, encoding='utf-8', xml_declaration=True)


def logos(stage: Path):
    """Size the existing CoreCut application icon with the Windows imaging library."""
    assets = stage / 'Assets'
    assets.mkdir()
    shell = Path(os.environ['SystemRoot']) / 'System32/WindowsPowerShell/v1.0/powershell.exe'
    script = r"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$src = [Drawing.Image]::FromFile($env:CORECUT_LOGO)
try {
    foreach ($spec in ($env:CORECUT_ICON_SIZES -split ',')) {
        $name, $size = $spec -split '='
        $bmp = [Drawing.Bitmap]::new([int]$size, [int]$size)
        try {
            $g = [Drawing.Graphics]::FromImage($bmp)
            try {
                $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                $g.DrawImage($src, 0, 0, [int]$size, [int]$size)
            } finally { $g.Dispose() }
            $bmp.Save((Join-Path $env:CORECUT_ASSETS "$name.png"), [Drawing.Imaging.ImageFormat]::Png)
        } finally { $bmp.Dispose() }
    }
} finally { $src.Dispose() }
"""
    subprocess.run([str(shell), '-NoProfile', '-NonInteractive', '-Command', script],
                   env={**os.environ, 'CORECUT_ASSETS': str(assets),
                        'CORECUT_LOGO': str(setup.ROOT / 'assets/icons/corecut_logo_512.png'),
                        'CORECUT_ICON_SIZES': ','.join(f'{k}={v}' for k, v in ICONS.items())},
                   check=True, timeout=60)


def check_engine(engine: Path, expected: str, version: str):
    setup.check_entry(engine)
    if not re.fullmatch('[a-f0-9]{64}', expected) or setup.sha256(engine) != expected:
        raise ValueError('Store engine SHA-256 mismatch')
    marker = f'CoreCut.Store.Managed.v1.{version}'.encode('ascii')
    with engine.open('rb') as stream, mmap.mmap(stream.fileno(), 0, access=mmap.ACCESS_READ) as pe:
        offset = int.from_bytes(pe[60:64], 'little')
        if (pe[:2] != b'MZ' or offset < 64 or pe[offset:offset + 6] != b'PE\x00\x00\x64\x86'
                or pe.find(marker) < 0):
            raise ValueError('Build CoreCut for Windows x64 with --features microsoft-store')


def check_sdk(tool: Path):
    if (not tool.is_absolute() or tool.name.lower() != 'makeappx.exe'
            or setup.signer(tool) != MICROSOFT):
        raise ValueError('Provide the absolute path to Microsoft Windows SDK MakeAppx.exe')


def review_payload(payload: Path, inventory: Path) -> dict[str, str]:
    files = setup.manifest(payload, require_captions=True)
    if files.get('licenses/title-fonts.txt') != setup.sha256(setup.ROOT / 'mobile/www/title-fonts.txt'):
        raise ValueError('Missing or altered title font notices')
    if (not setup.reviewed_cards().keys() <= files.keys()
            or files != json.loads(inventory.read_text(encoding='utf-8-sig'))):
        raise ValueError('Use the complete, reviewed Windows factory inventory')
    return files


def source_notice(raw: bytes, version: str, commit: str | None) -> bytes:
    """Keep upstream notices and archive pins. Replace only the packaging instructions."""
    text = raw.decode('utf-8-sig').replace('\r\n', '\n')
    url = f'https://github.com/GilboyJohn/CoreCut/tree/v{version}'
    if url not in text:
        raise ValueError('Review the source references for this release')
    if commit is None:
        text = text.replace(url + '/src/patches', 'Dependency patches are in src/patches.')
        text = text.replace(url, 'Private MSIX preview. Source is in the local build checkout.')
    else:
        text = text.replace(url, f'https://github.com/GilboyJohn/CoreCut/tree/{commit}')
    text = text.replace('portable/sound-effects/', 'factory/sound-effects/')
    text = text.replace('You can replace the FFmpeg DLLs with compatible\nbuilds.',
                        'To use compatible replacement DLLs, rebuild the unpackaged\n'
                        'editor from the matching source. Windows protects Store files.')
    return text.encode('utf-8')


def stage_files(stage: Path, payload: Path, files: dict[str, str], engine: Path,
                digest: str, identity: dict[str, str], version: str,
                commit: str | None = None) -> dict[str, str]:
    expected = {}
    for path, sha in files.items():
        if path == 'README.txt':
            # The manual setup instructions are specific to GitHub downloads.
            continue
        name = path.replace('portable/', 'factory/', 1) if path.startswith('portable/') else path
        target = stage / name
        target.parent.mkdir(parents=True, exist_ok=True)
        if name == 'CoreCut.exe':
            shutil.copyfile(engine, target)
            check_engine(target, digest, version)
            sha = digest
        elif name == 'licenses/README.txt':
            raw = (payload / path).read_bytes()
            if hashlib.sha256(raw).hexdigest() != sha:
                raise ValueError('Source notice changed after inventory review')
            target.write_bytes(source_notice(raw, version, commit))
            sha = setup.sha256(target)
        else:
            shutil.copyfile(payload / path, target)
        expected[name] = sha
    (stage / 'AppxManifest.xml').write_bytes(manifest(identity, version))
    logos(stage)
    for name in ['AppxManifest.xml', *(f'Assets/{icon}.png' for icon in ICONS)]:
        expected[name] = setup.sha256(stage / name)
    return expected


def audit(path: Path, expected: dict[str, str]):
    """Read back every byte. Only the SDK's two packaging records may be additional."""
    found = set()
    with ZipFile(path) as package:
        for entry in package.infolist():
            name = unquote(entry.filename, errors='strict')
            if name in found or (name not in PACK_METADATA and name not in expected):
                raise ValueError(f'Unexpected or duplicate package entry: {name}')
            found.add(name)
            with package.open(entry) as content:
                sha = hashlib.file_digest(content, 'sha256').hexdigest()
            if name in expected and sha != expected[name]:
                raise ValueError(f'Packaged content differs from reviewed input: {name}')
    if found != set(expected) | PACK_METADATA:
        raise ValueError('Incomplete MSIX package')


def build(payload: Path, inventory: Path, engine: Path, engine_sha256: str, makeappx: Path,
          output: Path, identity: Path | None, source_commit: str | None):
    setup.require_fresh(output, payload)
    if output.suffix.lower() != '.msix':
        raise ValueError('Expected an .msix output')
    fields = read_identity(identity)
    if identity is not None:
        if not re.fullmatch('[a-f0-9]{40}', source_commit or ''):
            raise ValueError('Specify the full source commit for the Store build')
        def git(*args):
            return subprocess.check_output(['git', *args], cwd=setup.ROOT, text=True, timeout=60).strip()
        if git('rev-parse', 'HEAD') != source_commit or git('status', '--porcelain'):
            raise ValueError('The Store build needs a clean checkout at the source commit')
    elif source_commit is not None:
        raise ValueError('Use --source-commit with a reserved identity only')
    version = setup.workspace_version()
    digest = engine_sha256.lower()
    check_sdk(makeappx)
    check_engine(engine, digest, version)
    files = review_payload(payload, inventory)
    with TemporaryDirectory(dir=output.parent) as folder:
        stage = Path(folder) / 'app'
        stage.mkdir()
        expected = stage_files(stage, payload, files, engine, digest, fields, version, source_commit)
        package = Path(folder) / 'package.msix'
        # Keep MakeAppx semantic validation on. Never reuse a previous output.
        result = subprocess.run([str(makeappx), 'pack', '/d', str(stage), '/p', str(package), '/no'],
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=900)
        if result.returncode:
            raise ValueError(result.stdout[-1800:].decode(errors='replace'))
        audit(package, expected)
        # Windows rename refuses a destination created while the packager ran.
        package.rename(output)
    label = 'Private preview' if identity is None else 'Partner Center candidate'
    print(f'{label} | unsigned | Windows x64 | {package_version(version)}')
    print(f'Verified {len(expected):,} application files and {len(PACK_METADATA)} SDK records')
    print(f'{setup.sha256(output)}  {output.name}')


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    for arg in ('payload', 'inventory', 'engine', 'makeappx', 'output'):
        parser.add_argument('--' + arg, type=Path, required=True)
    parser.add_argument('--engine-sha256', required=True)
    parser.add_argument('--source-commit', help='Clean source revision for a reserved product')
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--preview', action='store_true', help='Use a local test identity only')
    mode.add_argument('--identity', type=Path, help='Four public product identity fields as JSON')
    opts = vars(parser.parse_args())
    opts.pop('preview')
    if sys.platform != 'win32':
        parser.error('Build the package on Windows with the Windows SDK')
    try:
        build(**opts)
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        parser.error(str(error))


if __name__ == '__main__':
    main()
