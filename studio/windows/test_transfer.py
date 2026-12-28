# SPDX-License-Identifier: AGPL-3.0-or-later
"""Run the embedded helper against disposable folders only. No app is run."""
from pathlib import Path
import os
import subprocess
import tempfile
import unittest


HERE = Path(__file__).resolve().parent
POWERSHELL = Path(os.environ.get('SystemRoot', '')) / 'System32/WindowsPowerShell/v1.0/powershell.exe'


@unittest.skipUnless(POWERSHELL.is_file(), 'Windows PowerShell is required')
class TransferTests(unittest.TestCase):
    def run_helper(self, body):
        # Like the release build, run compiled-in code without injecting
        # paths into it. Synthetic folders include shell metacharacters.
        code = '\n'.join((HERE / name).read_text(encoding='utf8')
                         for name in ('transfer.ps1', 'update.ps1'))
        with tempfile.TemporaryDirectory(prefix='CoreCut & QA ') as root:
            env = dict(os.environ, CORECUT_FIXTURE=root)
            env.pop('PSModulePath', None)
            code += r"""
$ErrorActionPreference = 'Stop'
$root = $env:CORECUT_FIXTURE
$before = "$root\Programs\CoreCut 0.2.17"
$next = "$root\CoreCut 0.2.18"
$backup = "$root\backup"
$menu = "$root\Menu"
foreach ($folder in @($before,$next)) {
    [void][IO.Directory]::CreateDirectory("$folder\portable")
    [IO.File]::WriteAllText("$folder\CoreCut.exe",$folder)
    [IO.File]::WriteAllText("$folder\onnxruntime.dll",$folder)
}
[void][IO.Directory]::CreateDirectory($menu)
function Check([bool]$ok,[string]$why) { if (!$ok) { throw $why } }
function ExpectFailure([scriptblock]$action) {
    try { & $action } catch { return }
    throw 'Expected the operation to fail.'
}
"""
            result = subprocess.run(
                [str(POWERSHELL), '-NoProfile', '-NonInteractive', '-Command', code + body],
                cwd=root, env=env, capture_output=True, timeout=180, creationflags=subprocess.CREATE_NO_WINDOW)
            self.assertEqual(result.returncode, 0, result.stderr.decode(errors='replace'))

    def test_backup_data_and_rollback(self):
        self.run_helper(r"""
foreach ($name in @('recent.json','settings.json','draft.corecut','capture 01.mp4','Projects\Harbor\Frame 01.png')) {
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName("$before\portable\$name"))
    [IO.File]::WriteAllText("$before\portable\$name",'keep')
}
[IO.File]::WriteAllText("$before\portable\extra.dll",'untrusted')
[IO.File]::WriteAllText("$before\portable\factory.txt",'old')
[IO.File]::WriteAllText("$next\portable\factory.txt",'new')
ExpectFailure { Copy-CoreCutData $before $before }
ExpectFailure { Copy-CoreCutData $before "$before\portable" }
Copy-CoreCutData $before $next
Check (![IO.File]::Exists("$next\portable\extra.dll")) 'copied old runtime'
Check ([IO.File]::ReadAllText("$next\portable\factory.txt") -eq 'new') 'new factory file changed'
ExpectFailure { Switch-CoreCutFolder $before $next $backup { throw 'startup failed' } }
Check ([IO.File]::ReadAllText("$before\CoreCut.exe") -eq $before) 'failed to restore original'
Check (![IO.Directory]::Exists($backup)) 'rollback failed'
Switch-CoreCutFolder $before $next $backup { param($target)
    Check ([IO.File]::ReadAllText("$target\CoreCut.exe") -eq $next) 'failed to install'
}
foreach ($name in @('recent.json','settings.json','draft.corecut','capture 01.mp4','Projects\Harbor\Frame 01.png')) {
    foreach ($folder in @($before,$backup)) {
        Check ([IO.File]::ReadAllText("$folder\portable\$name") -eq 'keep') 'lost data'
    }
}
Check ([IO.File]::Exists("$backup\portable\extra.dll")) 'originals lost'
ExpectFailure { Switch-CoreCutFolder $before $next $backup {} }
Check ([IO.File]::ReadAllText("$before\CoreCut.exe") -eq $next) 'backup collision replaced active editor'
""")

    def test_only_managed_shortcuts_are_retargeted(self):
        self.run_helper(r"""
$shell = New-Object -ComObject WScript.Shell
Set-CoreCutLinks $before '0.2.17' $menu $root ''
Check ($shell.CreateShortcut("$menu\CoreCut.lnk").TargetPath -eq "$before\CoreCut.exe") 'new link'
Set-CoreCutLinks $next '0.2.18' $menu $root ''
Check ($shell.CreateShortcut("$menu\CoreCut.lnk").TargetPath -eq "$next\CoreCut.exe") 'upgrade'
Check ([IO.Directory]::GetFiles("$next\portable\shortcut-backups").Length -eq 1) 'shortcut backup'
$custom = $shell.CreateShortcut("$menu\CoreCut.lnk")
$custom.TargetPath = "$before\CoreCut.exe"
$custom.Arguments = '--custom'
$custom.Save()
Set-CoreCutLinks $next '0.2.18' $menu $root ''
Check ($shell.CreateShortcut("$menu\CoreCut.lnk").Arguments -eq '--custom') 'changed private link'
Check ($shell.CreateShortcut("$menu\CoreCut 0.2.18.lnk").TargetPath -eq "$next\CoreCut.exe") 'missing fallback'
""")

    def test_reject_unsigned_wrong_publisher_tampered_and_downgrade(self):
        self.run_helper(r"""
$env:CORECUT_OLD_EXE = "$before\CoreCut.exe"
$env:CORECUT_OLD_VERSION = '0.2.17'
$env:CORECUT_NEW_VERSION = '0.2.18'
$env:CORECUT_NEW_SETUP = "$root\CoreCut-0.2.18-Windows-x64-Setup.exe"
[IO.File]::WriteAllText($env:CORECUT_NEW_SETUP,'fixture')
$env:CORECUT_NEW_SHA256 = (Get-FileHash -LiteralPath $env:CORECUT_NEW_SETUP).Hash
ExpectFailure { Confirm-CoreCutPackage }
$script:subject = 'example'
$script:stamp = $true
function Get-AuthenticodeSignature([string]$LiteralPath) {
    $who = if ($LiteralPath -eq $env:CORECUT_OLD_EXE) { 'example' } else { $script:subject }
    [pscustomobject]@{Status='Valid'; SignatureType='Authenticode'; TimeStamperCertificate=$script:stamp;
        SignerCertificate=[pscustomobject]@{Subject=$who;Issuer='example CA'}}
}
Check ((Get-CoreCutPublisher $env:CORECUT_OLD_EXE) -eq 'example') 'fixture identity'
$script:stamp = $false
ExpectFailure { Get-CoreCutPublisher $env:CORECUT_OLD_EXE }
$script:stamp = $true
$script:subject = 'different'
try { Confirm-CoreCutPackage; throw 'accepted mismatch' }
catch { Check ($_.Exception.Message -like '*Unexpected setup publisher*') 'publisher' }
$script:subject = 'example'
$env:CORECUT_OLD_VERSION = '0.2.19'
try { Confirm-CoreCutPackage; throw 'accepted downgrade' }
catch { Check ($_.Exception.Message -like '*checksum mismatch*') 'downgrade' }
$env:CORECUT_OLD_VERSION = '0.2.17'
[IO.File]::AppendAllText($env:CORECUT_NEW_SETUP,'changed')
try { Confirm-CoreCutPackage; throw 'accepted tamper' }
catch { Check ($_.Exception.Message -like '*checksum mismatch*') 'digest' }
""")
