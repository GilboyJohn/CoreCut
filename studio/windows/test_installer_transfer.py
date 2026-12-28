# SPDX-License-Identifier: AGPL-3.0-or-later
"""Exercise setup's compiled transfer helper in disposable directories."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from . import setup


@unittest.skipUnless(sys.platform == 'win32', 'Windows installer')
class InstallerTransferTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory(prefix='CoreCut build ')
        cls.addClassCleanup(tmp.cleanup)
        setup.compile_transfer(Path(tmp.name))
        cls.helper = Path(tmp.name) / 'CoreCutTransfer.exe'

    @staticmethod
    def installation(path):
        (path / 'portable').mkdir(parents=True)
        (path / 'CoreCut.exe').write_bytes(b'fixture')
        return path

    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='CoreCut & QA ')
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.old = self.installation(self.root / 'Programs/CoreCut 0.2.17')
        self.new = self.installation(self.root / 'CoreCut 0.2.18')

    def copy(self, expected, target=None):
        run = subprocess.run([self.helper, 'copy', self.old, target or self.new],
                             cwd=self.root, timeout=30)
        self.assertEqual(run.returncode, expected)

    def test_profile_and_projects_survive_without_old_programs(self):
        source = self.old / 'portable'
        target = self.new / 'portable'
        (source / 'My projects').mkdir()
        (source / 'My projects/Footage').mkdir()
        data = {'settings.json': b'{}', 'My projects/Isla.corecut': b'original draft',
                'recent.json': b'[]', 'My projects/frame 01.png': bytes(range(256))}
        data['My projects/Footage/Harbor.mp4'] = b'local media'
        data['My projects/Harbor.corecut'] = b'original edit'
        for name, value in data.items():
            (source / name).write_bytes(value)
        for folder, version in ((source, 'old'), (target, 'factory')):
            (folder / 'effect.wgsl').write_text(version)
        blocked = ['extra.DLL', 'old.exe', 'custom.lnk', 'startup.ps1', 'run.cmd', 'load.js']
        for name in blocked:
            (source / name).write_bytes(b'old')
        self.copy(0)
        for name, value in data.items():
            self.assertEqual((source / name).read_bytes(), value)
            self.assertEqual((target / name).read_bytes(), value)
        self.assertEqual((source / 'effect.wgsl').read_text(), 'old')
        self.assertEqual((target / 'effect.wgsl').read_text(), 'factory')
        for name in blocked:
            self.assertEqual((source / name).read_bytes(), b'old')
            self.assertFalse((target / name).exists())

    def test_reject_overlapping_incomplete_or_conflicting_installs(self):
        self.copy(1, self.old)
        self.copy(1, self.installation(self.old / 'portable/nested'))
        self.copy(1, self.root)
        (self.old / 'portable/name').write_bytes(b'original')
        (self.new / 'portable/name').mkdir()
        self.copy(1)
        self.assertEqual((self.old / 'portable/name').read_bytes(), b'original')
        self.assertTrue((self.new / 'portable/name').is_dir())

    def test_reject_directory_junction(self):
        import _winapi
        outside = self.root / 'outside'
        outside.mkdir()
        (outside / 'private').write_bytes(b'must stay outside')
        _winapi.CreateJunction(str(outside), str(self.old / 'portable/link'))
        self.copy(1)
        self.assertFalse((self.new / 'portable/link').exists())

    def test_managed_and_custom_shortcuts_in_disposable_menu_only(self):
        # Invoke the helper's menu routine with a private path. Never use the
        # installer 'link' entry point that selects the real user's Start menu.
        (self.root / 'Menu').mkdir()
        env = dict(os.environ, CORECUT_FIXTURE=str(self.root), CORECUT_HELPER=str(self.helper))
        env.pop('PSModulePath', None)
        ps = Path(os.environ['SystemRoot']) / 'System32/WindowsPowerShell/v1.0/powershell.exe'
        code = r"""
$ErrorActionPreference = 'Stop'
$dir = $env:CORECUT_FIXTURE
$old = "$dir\Programs\CoreCut 0.2.17"
$new = "$dir\CoreCut 0.2.18"
$menu = "$dir\Menu"
$stable = "$menu\CoreCut.lnk"
$alt = "$menu\CoreCut 0.2.18.lnk"
$shell = New-Object -ComObject WScript.Shell
$type = [Reflection.Assembly]::LoadFrom($env:CORECUT_HELPER).GetType('Transfer')
$method = $type.GetMethod('Shortcuts', [Reflection.BindingFlags]'Static,NonPublic')
function Set-TestShortcut([string]$path, [string]$version) {
    [void]$method.Invoke($null, [object[]]@('', $path, $version, $menu, $dir))
}
Set-TestShortcut $old '0.2.17'
if ($shell.CreateShortcut($stable).TargetPath -ne "$old\CoreCut.exe") { throw 'initial link' }
$original = [Convert]::ToBase64String([IO.File]::ReadAllBytes($stable))
Set-TestShortcut $new '0.2.18'
if ($shell.CreateShortcut($stable).TargetPath -ne "$new\CoreCut.exe") { throw 'upgrade link' }
$backup = [IO.Directory]::GetFiles("$new\portable\shortcut-backups")
if ($backup.Length -ne 1 -or [Convert]::ToBase64String([IO.File]::ReadAllBytes($backup[0])) -cne $original) {
    throw 'backup'
}
$custom = $shell.CreateShortcut($stable)
$custom.TargetPath = "$old\CoreCut.exe"
$custom.Arguments = '--custom'
$custom.Save()
Set-TestShortcut $new '0.2.18'
if ($shell.CreateShortcut($stable).Arguments -ne '--custom') { throw 'changed custom link' }
if ($shell.CreateShortcut($alt).TargetPath -ne "$new\CoreCut.exe") { throw 'fallback link' }
"""
        run = subprocess.run([ps, '-NoProfile', '-NonInteractive', '-Command', code],
                             env=env, cwd=self.root, capture_output=True,
                             creationflags=subprocess.CREATE_NO_WINDOW, timeout=90)
        self.assertEqual(run.returncode, 0, run.stderr.decode(errors='replace'))
