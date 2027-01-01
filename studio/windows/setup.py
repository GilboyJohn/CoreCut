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
# One reviewed release only. Do not derive this from the workspace version.
MANUAL_VERSION = '0.2.22'
MANUAL_NOTICE = f'CoreCut {MANUAL_VERSION} unsigned setup for manual installation'
# Leave room for the longest path in the package, including effect folders.
MAX_DIR = 160

# The sole bundled speech model is also pinned in corecut-speech/src/transcribe.rs.
CAPTION_FILES = {
    'portable/whisper-models/ggml-tiny.en.bin':
        '921e4cf8686fdd993dcd081a5da5b6c365bfde1162e72b08d75ac75289920b1f',
    'licenses/Whisper-MIT.txt':
        'b5d65a59060e68c4ff940e1eddfa6f94b2d68fdf58ed7f4dd57721c997e35e9d',
}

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


def reviewed_cards() -> dict[str, str]:
    """Allow only the exact factory renders, never a user's cache."""
    cards = {}
    for line in (HERE / 'cards.sha256').read_text(encoding='ascii').splitlines():
        checksum, _, name = line.partition('  ')
        if (not re.fullmatch(r'[a-f0-9]{64}', checksum)
                or not re.fullmatch(r'portable/cards/(?:studio\.[tv]-|corecut\.)'
                                    r'[a-z0-9-]+-[a-f0-9]{16}\.jpg', name)
                or name in cards):
            raise ValueError('Invalid effect preview manifest')
        cards[name] = checksum
    if len(cards) != 276:
        raise ValueError('Expected 276 factory previews')
    return cards


def check_cards(previews: dict[str, str], *, current: bool):
    expected = reviewed_cards()
    if not current and len(previews) == 274:
        # Read-only verification of the original 0.2.21 release. New builds
        # must match the entire manifest, including Source Grade and Party Rise.
        expected.pop('portable/cards/corecut.source-grade-d727e7c5fe0d1bc1.jpg')
        expected.pop('portable/cards/corecut.party-rise-166261b34191e3ac.jpg')
    if previews != expected:
        raise ValueError('Unexpected, missing or altered effect previews')


def manifest(folder: Path, *, installed: bool = False,
             require_captions: bool = False) -> dict[str, str]:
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
    if installed:
        marker = hashlib.sha256(str(folder).encode('utf-16-le')).hexdigest()
        if files.pop('.corecut-installed', None) != marker:
            raise ValueError('The installation marker must match the exact installation folder')
    expected = ROOT_FILES | {'portable/sound-effects/library.json'}
    notices = {f for f in files if re.fullmatch(r'licenses/[A-Za-z0-9][A-Za-z0-9._ +\-]{0,75}\.txt', f)}
    if 'licenses/README.txt' not in notices:
        raise ValueError('Redistribution notices missing from licenses/README.txt')
    if any(b'\x00' in (folder / f).read_bytes() for f in notices):
        raise ValueError('Expected plain-text redistribution notices')
    expected.update(notices)
    # Older inventories lack this pair. A newly built setup must have both.
    if require_captions or CAPTION_FILES.keys() & files.keys():
        if any(files.get(name) != digest for name, digest in CAPTION_FILES.items()):
            raise ValueError('Invalid offline caption model or notice')
        expected.update(CAPTION_FILES)
    for kind in ('t', 'v'):
        pattern = rf'portable/effects/studio\.{kind}-[a-z0-9-]+/effect\.toml'
        manifests = [f for f in files if re.fullmatch(pattern, f)]
        if len(manifests) != 70:
            raise ValueError(f'Unexpected effect count for {kind}')
        for item in manifests:
            folder_name = item.rsplit('/', 1)[0]
            for name in ('effect.toml', 'effect.wgsl', 'fixtures.toml'):
                expected.add(f'{folder_name}/{name}')
    index = json.loads((folder / 'portable/sound-effects/library.json').read_text(encoding='utf8'))
    sounds = index['sounds']
    # Smoke tests can read an earlier package. Only the current complete
    # sound library can enter a newly built installer.
    counts = (1817,) if require_captions else (1465, 1817)
    if len(sounds) not in counts or len({s['file'] for s in sounds}) != len(sounds):
        raise ValueError('Unexpected or duplicate sound files')
    for sound in sounds:
        filename = sound['file']
        path = f'portable/sound-effects/{filename}'
        if (not re.fullmatch(r'studio-[a-z0-9-]+-[a-f0-9]{12}\.wav', filename)
                or files.get(path) != sound['sha256']):
            raise ValueError('Sound manifest mismatch')
        expected.add(path)
    previews = {k: v for k, v in files.items() if k.startswith('portable/cards/')}
    if previews:
        check_cards(previews, current=require_captions)
        expected.update(previews)
    if files.keys() != expected:
        raise ValueError(f'Missing or unexpected package files: {sorted(files.keys() ^ expected)}')
    return files


def require_fresh(path: Path, payload: Path):
    if (not path.is_absolute() or not path.parent.is_dir() or os.path.lexists(path)
            or path.resolve().is_relative_to(ROOT)
            or path.resolve().is_relative_to(payload.resolve())):
        raise ValueError('Choose a new absolute path outside the checkout and the input folder')


def authenticode(path: Path) -> dict:
    """Read Windows trust and signer metadata without interpolating shell input."""
    if not stat.S_ISREG(check_entry(path).st_mode):
        raise ValueError(f'Expected an ordinary executable file: {path.name}')
    shell = Path(os.environ['SystemRoot']) / 'System32/WindowsPowerShell/v1.0/powershell.exe'
    script = """
$ErrorActionPreference = 'Stop'
$env:PSModulePath = "$PSHOME/Modules"
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$s = Get-AuthenticodeSignature -LiteralPath $env:CORECUT_VERIFY_FILE
$version = (Get-Item -LiteralPath $env:CORECUT_VERIFY_FILE).VersionInfo
@{
    status = [string]$s.Status
    kind = [string]$s.SignatureType
    subject = $s.SignerCertificate.Subject
    issuer = $s.SignerCertificate.Issuer
    timestamped = $null -ne $s.TimeStamperCertificate
    description = $version.FileDescription
    version = $version.ProductVersion
} | ConvertTo-Json -Compress
"""
    result = subprocess.run(
        [str(shell), '-NoProfile', '-NonInteractive', '-Command', script],
        env={**os.environ, 'CORECUT_VERIFY_FILE': str(path.absolute())},
        stdout=subprocess.PIPE, encoding='utf-8', check=True, timeout=120,
    )
    return json.loads(result.stdout)


def signer(path: Path) -> str:
    signature = authenticode(path)
    if (signature['status'] != 'Valid' or signature['kind'] != 'Authenticode'
            or not signature['subject'] or not signature['issuer']
            or signature['subject'] == signature['issuer']
            or not signature['timestamped']):
        raise ValueError(f'{path.name} requires a trusted, timestamped Authenticode signature')
    return signature['subject']


def windows_signtool(tool: Path | None) -> Path:
    if tool is None:
        sdk = Path(os.environ['ProgramFiles(x86)']) / 'Windows Kits/10/bin'
        tools = [p for p in sdk.glob('10.*/x64/signtool.exe')
                 if re.fullmatch(r'10\.\d+\.\d+\.\d+', p.parents[1].name)]
        if not tools:
            raise ValueError('Install the Windows SDK or supply --signtool')
        tool = max(tools, key=lambda p: tuple(map(int, p.parents[1].name.split('.'))))
    if (not tool.is_absolute() or tool.name.lower() != 'signtool.exe'
            or not signer(tool).startswith('CN=Microsoft Corporation, ')):
        raise ValueError('Expected an absolute path to Microsoft Windows SDK signtool.exe')
    return tool


def check_signatures(files: dict[Path, str], *, publisher: str | None = None,
                     development: bool = False, signtool: Path | None = None):
    if development:
        if publisher is not None or signtool is not None:
            raise ValueError('Development builds cannot specify a publisher or SignTool')
        print('Private development build only. Signature checks disabled.')
        return
    if not publisher or not publisher.strip():
        raise ValueError('Provide the approved publisher certificate subject or use --development')
    tool = windows_signtool(signtool)
    for path in files:
        if signer(path) != publisher:
            raise ValueError(f'Unexpected publisher for {path.name}')
        # /tw warns on missing timestamps. Warnings (exit 2) also block release.
        subprocess.run([str(tool), 'verify', '/pa', '/all', '/tw', str(path.absolute())],
                       check=True, timeout=120)
    for path, digest in files.items():
        if sha256(path) != digest:
            raise ValueError(f'File changed during signature verification: {path.name}')


def workspace_version() -> str:
    with (ROOT / 'src/Cargo.toml').open('rb') as source:
        version = tomllib.load(source)['workspace']['package']['version']
    if not re.fullmatch(r'\d+\.\d+\.\d+', version):
        raise ValueError('Expected a three-part numeric version')
    return version


def check_manual(path: Path, digest: str, *, installer: bool = False):
    """Check a release input against an independently recorded build digest."""
    if workspace_version() != MANUAL_VERSION:
        raise ValueError(f'Manual unsigned packaging applies only to {MANUAL_VERSION}')
    if not re.fullmatch(r'[a-fA-F0-9]{64}', digest) or sha256(path) != digest.lower():
        raise ValueError(f'Expected the approved SHA-256 for {path.name}')
    info = authenticode(path)
    if info['status'] != 'NotSigned' or info['subject'] or info['timestamped']:
        raise ValueError(f'Expected a genuinely unsigned file: {path.name}')
    if info.get('version') != MANUAL_VERSION:
        raise ValueError(f'Expected product version {MANUAL_VERSION} for {path.name}')
    if installer and (path.name != f'CoreCut-{MANUAL_VERSION}-Windows-x64-Setup.exe'
                      or info['description'] != MANUAL_NOTICE):
        raise ValueError(f'Expected the manual {MANUAL_VERSION} installer')
    if sha256(path) != digest.lower():
        raise ValueError(f'File changed during inspection: {path.name}')


def compile_transfer(temporary: Path):
    """Build the installer-only helper with the inbox .NET Framework compiler."""
    compiler = Path(os.environ['SystemRoot']) / 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    info = authenticode(compiler)
    if (info['status'] != 'Valid' or not info['subject']
            or not info['subject'].startswith(('CN=Microsoft Windows, O=Microsoft Corporation,',
                                               'CN=Microsoft Corporation, O=Microsoft Corporation,'))):
        raise ValueError('Expected the Windows .NET Framework C# compiler')
    shutil.copyfile(HERE / 'Transfer.cs', temporary / 'Transfer.cs')
    subprocess.run([str(compiler), '/nologo', '/noconfig', '/warnaserror+', '/target:winexe',
                    '/platform:x64', '/optimize+', '/debug-', '/out:CoreCutTransfer.exe',
                    '/reference:System.dll', '/reference:System.Core.dll',
                    '/reference:Microsoft.CSharp.dll', 'Transfer.cs'],
                   cwd=temporary, timeout=90, check=True)


def build(payload: Path, nsis: Path, output: Path, *, publisher: str | None = None,
          development: bool = False, signtool: Path | None = None,
          manual_sha256: str | None = None):
    require_fresh(output, payload)
    version = workspace_version()
    name = f'CoreCut-{version}-Windows-x64-Setup.exe'
    if output.name != name:
        raise ValueError(f'Expected output filename {name}')
    expected = manifest(payload, require_captions=True)
    # Older inventories can still be verified. A new installer must include
    # the original notices for every font embedded in the desktop editor.
    if expected.get('licenses/title-fonts.txt') != sha256(ROOT / 'mobile/www/title-fonts.txt'):
        raise ValueError('Missing or altered title font notices')
    defines = []
    if manual_sha256 is not None:
        if development or publisher is not None or signtool is not None:
            raise ValueError('Choose only one distribution mode')
        check_manual(payload / 'CoreCut.exe', manual_sha256)
        if expected['CoreCut.exe'] != manual_sha256.lower():
            raise ValueError('Editor changed during packaging')
        defines.append(f'/DMANUAL_NOTICE={MANUAL_NOTICE}')
    else:
        check_signatures({payload / 'CoreCut.exe': expected['CoreCut.exe']},
                         publisher=publisher, development=development, signtool=signtool)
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
        compile_transfer(tmp)
        # Stage the exact inventory. Never include settings, logs or drafts
        # generated in a previously opened copy of the app.
        for rel, digest in expected.items():
            staged = tmp / 'payload' / rel
            staged.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(payload / rel, staged)
            if sha256(staged) != digest:
                raise ValueError(f'Input changed during staging: {rel}')
        subprocess.run([str(tmp / 'nsis-3.13/makensis.exe'), '/V3', '/WX', '/NOCONFIG',
                        f'/DVERSION={version}', f'/DMAX_DIR={MAX_DIR}', *defines, 'setup.nsi'],
                       cwd=tmp, check=True)
        with (tmp / name).open('rb') as source, output.open('xb') as target:
            shutil.copyfileobj(source, target, 1024 * 1024)
        if sha256(tmp / name) != sha256(output):
            raise ValueError('Output copy did not match compiler output')
    print(f'Packed {len(expected)} files. SHA-256 {sha256(output)}  {name}')
    if manual_sha256 is not None:
        check_manual(output, sha256(output), installer=True)
        print(f'Manual {MANUAL_VERSION} only. Both executables are unsigned. Run verify before release.')
    elif not development:
        print('Sign and timestamp the setup file, then run verify before release.')


def verify(payload: Path, installer: Path, destination: Path | None = None, *,
           publisher: str | None = None, development: bool = False, signtool: Path | None = None,
           manual_sha256: str | None = None, installer_sha256: str | None = None):
    if (not installer.is_absolute() or not stat.S_ISREG(check_entry(installer).st_mode)
            or installer.resolve().is_relative_to(payload.resolve())
            or installer.samefile(payload / 'CoreCut.exe')):
        raise ValueError('Expected a separate installer outside the portable folder')
    if destination is None and (development or manual_sha256 is not None):
        raise ValueError('Signature verification cannot be skipped without a smoke test')
    if destination is not None:
        require_fresh(destination, payload)
        if len(str(destination)) > MAX_DIR or '..' in destination.parts or '"' in str(destination):
            raise ValueError('Expected a short absolute destination')
    expected = manifest(payload)
    digest = sha256(installer)
    if manual_sha256 is not None:
        if development or publisher is not None or signtool is not None or not installer_sha256:
            raise ValueError('Manual verification requires both SHA-256 values and no other mode')
        check_manual(payload / 'CoreCut.exe', manual_sha256)
        check_manual(installer, installer_sha256, installer=True)
        if expected['CoreCut.exe'] != manual_sha256.lower() or digest != installer_sha256.lower():
            raise ValueError('Release inputs changed during inspection')
    else:
        if installer_sha256 is not None:
            raise ValueError('Installer digest applies only to the manual release')
        check_signatures({payload / 'CoreCut.exe': expected['CoreCut.exe'], installer: digest},
                         publisher=publisher, development=development, signtool=signtool)
    if destination is None:
        print(f'Verified editor and setup publisher and timestamps. Setup SHA-256 {digest}')
        return
    # /S skips the entire completion page, including both optional actions.
    # NSIS GetOptions needs /DEST="a path with spaces", without quoting
    # the option name itself. Pass the command line directly, without a shell.
    command = subprocess.list2cmdline([str(installer), '/S']) + f' /DEST="{destination}"'
    subprocess.run(command, check=True, timeout=300)
    if manifest(destination, installed=True) != expected:
        raise ValueError('The installed files differ from the approved portable folder')
    if sha256(installer) != digest:
        raise ValueError('Installer changed during installation')
    retry = subprocess.run(command, timeout=300)
    if retry.returncode != 5 or manifest(destination, installed=True) != expected or sha256(installer) != digest:
        raise ValueError('Setup did not safely refuse the existing folder')
    print(f'Verified all {len(expected)} SHA-256 hashes and existing-folder refusal.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    pack = commands.add_parser('build', allow_abbrev=False)
    pack.add_argument('--nsis', type=Path, required=True)
    pack.add_argument('--output', type=Path, required=True)
    test = commands.add_parser('verify', allow_abbrev=False)
    test.add_argument('--destination', type=Path, required=True)
    test.add_argument('--installer-sha256', help='Setup build digest for the manual release')
    signatures = commands.add_parser('verify-signatures')
    signatures.add_argument('--publisher', required=True)
    for command in (test, signatures):
        command.add_argument('--installer', type=Path, required=True)
    for command in (pack, test):
        mode = command.add_mutually_exclusive_group(required=True)
        mode.add_argument('--publisher', help='Approved full certificate subject as shown by Windows')
        mode.add_argument('--development', action='store_true', help='Private unsigned tests only')
        mode.add_argument(f'--manual-unsigned-{MANUAL_VERSION}', dest='manual_sha256', metavar='EDITOR_SHA256',
                          help=f'Manual {MANUAL_VERSION} distribution only, with approved editor SHA-256')
    for command in (pack, test, signatures):
        command.add_argument('--payload', type=Path, required=True)
        command.add_argument('--signtool', type=Path, help='Absolute path to SDK signtool.exe')
    args = parser.parse_args()
    if sys.platform != 'win32':
        parser.error('The setup compiler and smoke test require Windows')
    options = dict(publisher=args.publisher, signtool=args.signtool,
                   development=getattr(args, 'development', False),
                   manual_sha256=getattr(args, 'manual_sha256', None))
    if args.command == 'build':
        build(args.payload, args.nsis, args.output, **options)
    else:
        verify(args.payload, args.installer, getattr(args, 'destination', None),
               installer_sha256=getattr(args, 'installer_sha256', None), **options)


if __name__ == '__main__':
    main()
