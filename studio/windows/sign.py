# SPDX-License-Identifier: AGPL-3.0-or-later
"""Sign a new Windows release file using the current user's certificate store."""

from __future__ import annotations

import argparse
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
from tempfile import TemporaryDirectory

if __package__:
    from . import setup
else:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import setup


def check_certificate(thumbprint: str, publisher: str) -> None:
    if not re.fullmatch('[0-9A-Fa-f]{40}', thumbprint) or not publisher.strip():
        raise ValueError('Expected a 40-digit hexadecimal certificate thumbprint and full subject')
    if sys.platform != 'win32':
        raise OSError('Windows is required for Authenticode signing')
    # Only public certificate identifiers cross the process boundary. The key
    # stays with its Windows provider, which may prompt for a hardware token.
    script = r"""
$ErrorActionPreference = 'Stop'
$env:PSModulePath = "$PSHOME/Modules"
$cert = Get-Item -LiteralPath ("Cert:\CurrentUser\My\" + $env:CORECUT_CERT_ID)
$now = Get-Date
if (!$cert.HasPrivateKey -or $cert.Subject -cne $env:CORECUT_CERT_SUBJECT -or
    $cert.Subject -eq $cert.Issuer -or $now -lt $cert.NotBefore -or $now -ge $cert.NotAfter -or
    $cert.EnhancedKeyUsageList.ObjectId -notcontains '1.3.6.1.5.5.7.3.3') {
    throw 'Expected a current code signing certificate for the approved publisher.'
}
$chain = [Security.Cryptography.X509Certificates.X509Chain]::new()
try {
    $chain.ChainPolicy.RevocationMode = 'Online'
    $chain.ChainPolicy.ApplicationPolicy.Add([Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.3')) | Out-Null
    if (!$chain.Build($cert)) { throw 'Windows cannot verify the code signing chain.' }
} finally { $chain.Dispose() }
"""
    shell = Path(os.environ['SystemRoot']) / 'System32/WindowsPowerShell/v1.0/powershell.exe'
    subprocess.run([str(shell), '-NoProfile', '-NonInteractive', '-Command', script],
                   env={**os.environ, 'CORECUT_CERT_ID': thumbprint, 'CORECUT_CERT_SUBJECT': publisher},
                   check=True, timeout=120)


def sign(source: Path, output: Path, thumbprint: str, publisher: str, signtool: Path | None) -> str:
    if (not stat.S_ISREG(setup.check_entry(source).st_mode) or source.suffix.lower() != '.exe'
            or output.suffix.lower() != '.exe' or os.path.lexists(output)):
        raise ValueError('Use an ordinary EXE and a new, unused EXE destination')
    check_certificate(thumbprint, publisher)
    tool = setup.windows_signtool(signtool)
    digest = setup.sha256(source)
    with TemporaryDirectory(dir=output.absolute().parent) as tmp:
        staged = Path(tmp) / 'CoreCut.exe'
        shutil.copyfile(source, staged)
        if setup.authenticode(staged)['status'] != 'NotSigned' or setup.sha256(staged) != digest:
            raise ValueError('Expected an unchanged, unsigned executable')
        # /sha1 identifies a certificate in CurrentUser\My. The file digest
        # and the RFC 3161 timestamp digest are both SHA-256.
        subprocess.run([str(tool), 'sign', '/s', 'My', '/sha1', thumbprint,
                        '/fd', 'SHA256', '/tr', 'http://timestamp.digicert.com',
                        '/td', 'SHA256', '/d', 'CoreCut', str(staged)],
                       check=True, timeout=300)
        signed = setup.sha256(staged)
        setup.check_signatures({staged: signed}, publisher=publisher, signtool=tool)
        if setup.sha256(source) != digest:
            raise ValueError('Source changed while signing')
        staged.rename(output)  # Windows refuses to replace an existing destination.
    return signed


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--input', required=True, type=Path)
    cli.add_argument('--output', required=True, type=Path)
    cli.add_argument('--thumbprint', required=True)
    cli.add_argument('--publisher', required=True)
    cli.add_argument('--signtool', type=Path)
    args = cli.parse_args()
    try:
        print(sign(args.input, args.output, args.thumbprint, args.publisher, args.signtool))
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        cli.exit(1, f'Could not sign {args.input.name}. {exc}\n')
