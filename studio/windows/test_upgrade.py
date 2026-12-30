# SPDX-License-Identifier: AGPL-3.0-or-later
"""Per-user upgrade trials in a private filesystem, with tiny versioned executables."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

from . import setup


@unittest.skipUnless(sys.platform == 'win32', 'Windows installer')
class UpgradeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = TemporaryDirectory(prefix='CoreCut upgrade build ')
        cls.addClassCleanup(tmp.cleanup)
        cls.build = Path(tmp.name)
        # Checks the system compiler's identity before using it.
        setup.compile_transfer(cls.build)
        cls.helper = cls.build / 'CoreCutTransfer.exe'
        compiler = Path(os.environ['SystemRoot']) / 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
        # The driver passes an isolated local root and menu, never the user's.
        (cls.build / 'Trial.cs').write_text(r'''
using System;
using System.IO;
using System.Reflection;
[assembly: AssemblyProduct("CoreCut")]
class Trial {
    [STAThread]
    static int Main(string[] args) {
        try {
            var root = Directory.GetCurrentDirectory();
            if (args[0] == "shortcut") {
                dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
                dynamic link = shell.CreateShortcut(Path.Combine(root, @"Menu\CoreCut.lnk"));
                link.TargetPath = Path.Combine(root, @"My editor\CoreCut.exe");
                link.Arguments = args[1];
                link.Save();
                return 0;
            }
            if (args[0] == "detect")
                return Transfer.Detect(root, Path.Combine(root, "Menu"), args[1], "choice");
            if (args[0] == "prepare")
                Transfer.Prepare(args[1], args[2], root, "stage");
            else if (args[0] == "fail")
                Transfer.SwitchFolders(args[1], args[2], args[3], delegate(string active) {
                    if (!File.Exists(Path.Combine(active, "replacement"))) return;
                    throw new IOException("Simulate a post-swap validation error");
                });
            else return 4;
            return 0;
        } catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
    }
}''', encoding='utf8')
        subprocess.run([compiler, '/nologo', '/main:Trial', '/out:Trial.exe',
                        'Transfer.cs', 'Trial.cs'], cwd=cls.build, check=True, timeout=45)
        for version in ('0.2.16', '0.2.20', '0.2.21', '0.2.100'):
            (cls.build / 'Editor.cs').write_text(
                'using System.Reflection;[assembly:AssemblyProduct("CoreCut")]'
                f'[assembly:AssemblyInformationalVersion("{version}")]'
                'class Editor { static void Main() {} }', encoding='utf8')
            subprocess.run([compiler, '/nologo', '/out:CoreCut.exe', 'Editor.cs'],
                           cwd=cls.build, check=True, timeout=45)
            (cls.build / 'CoreCut.exe').rename(cls.build / version)

    def setUp(self):
        tmp = TemporaryDirectory(prefix='CoreCut QA ')
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / 'Menu').mkdir()

    def install(self, name, version='0.2.20', marker=True):
        app = self.root / name
        (app / 'portable').mkdir(parents=True)
        shutil.copyfile(self.build / version, app / 'CoreCut.exe')
        for dll in ('onnxruntime.dll', 'onnxruntime_providers_shared.dll'):
            (app / dll).write_text('runtime')
        if marker:
            (app / '.corecut-installed').write_bytes(str(app).encode('utf-16-le'))
        return app

    def invoke(self, *args, expected=0):
        exe = self.helper if args[0] == 'upgrade' else self.build / 'Trial.exe'
        result = subprocess.run([exe, *args], cwd=self.root, timeout=40, capture_output=True)
        self.assertEqual(result.returncode, expected, result.stderr.decode(errors='replace'))

    def detect(self, release='0.2.21', expected=0):
        choice = self.root / 'choice'
        choice.unlink(missing_ok=True)
        self.invoke('detect', release, expected=expected)
        if expected == 2:
            self.assertFalse(choice.exists())
            return
        version, name = choice.read_bytes().decode('utf-16-le').splitlines()
        return version, Path(name)

    def test_uses_executable_versions_and_never_downgrades(self):
        old = self.install('Programs/CoreCut 0.2.14')
        latest = self.install('Programs/CoreCut 0.2.100', '0.2.100')
        self.install('Programs/CoreCut 0.2.21', '0.2.21')
        self.assertEqual(self.detect('0.3.0'), ('0.2.100', latest))
        self.assertEqual(self.detect(), ('0.2.20', old))
        self.detect('0.2.20', expected=2)
        self.install('Programs/CoreCut-backup-0.2.16-previous', '0.2.16', marker=False)
        self.install('Programs/CoreCut-stage-0123456789ab', '0.2.16')
        self.detect('0.2.20', expected=2)

    def test_fallbacks_do_not_replace_portable_or_stale_installations(self):
        portable = self.install('CoreCutUpdates/v0.2.20', marker=False)
        self.assertEqual(self.detect(expected=3), ('0.2.20', portable))
        self.invoke('prepare', portable, '0.2.21', expected=1)
        old = self.install('Programs/CoreCut 0.2.16', '0.2.16', marker=False)
        self.assertEqual(self.detect(), ('0.2.16', old))
        self.invoke('prepare', old, '0.2.21')
        moved = old.rename(self.root / 'Programs/CoreCut moved')
        self.invoke('prepare', moved, '0.2.21', expected=1)
        other = self.install('Programs/CoreCut 0.2.20')
        (other / '.corecut-installed').write_bytes(str(moved).encode('utf-16-le'))
        self.assertEqual(self.detect(expected=3), ('0.2.20', portable))
        self.invoke('prepare', other, '0.2.21', expected=1)
        (portable / 'onnxruntime.dll').unlink()
        self.assertEqual(self.detect(expected=3), ('0.2.16', moved))
        (moved / 'CoreCut.exe').unlink()
        self.detect(expected=2)

    def test_custom_install_detected_from_standard_shortcut_without_arguments(self):
        app = self.install('My editor')
        self.invoke('shortcut', '--custom')
        self.detect(expected=2)
        self.invoke('shortcut', '')
        self.assertEqual(self.detect(), ('0.2.20', app))

    def test_replacement_preserves_active_path_data_and_full_backup(self):
        app = self.install('Programs/CoreCut 家 & QA')
        prior = (app / 'CoreCut.exe').read_bytes()
        profile = app / 'portable'
        (profile / 'settings.json').write_text('custom')
        (profile / 'project.corecut').write_text('my edit')
        (profile / 'extra.dll').write_text('old executable')
        self.invoke('prepare', app, '0.2.21')
        before, name = (self.root / 'stage').read_bytes().decode('utf-16-le').splitlines()
        staged = self.install(name, '0.2.21')
        (staged / 'portable/factory').write_text('new resource')
        self.invoke('upgrade', app, staged, '0.2.21', before)
        backup, = app.parent.glob('CoreCut-backup-0.2.20-*')
        self.assertFalse(staged.exists())
        self.assertEqual((app / 'CoreCut.exe').read_bytes(), (self.build / '0.2.21').read_bytes())
        self.assertEqual((backup / 'CoreCut.exe').read_bytes(), prior)
        self.assertEqual((app / '.corecut-installed').read_bytes(), str(app).encode('utf-16-le'))
        for directory in (app, backup):
            self.assertEqual((directory / 'portable/settings.json').read_text(), 'custom')
            self.assertEqual((directory / 'portable/project.corecut').read_text(), 'my edit')
        self.assertFalse((profile / 'extra.dll').exists())
        self.assertEqual((backup / 'portable/extra.dll').read_text(), 'old executable')
        self.assertEqual((profile / 'factory').read_text(), 'new resource')
        self.assertEqual(self.detect('0.2.22'), ('0.2.21', app))

    def test_loose_files_invalid_versions_and_links_do_not_change_original(self):
        import _winapi
        old = self.install('Programs/CoreCut 0.2.20')
        stage = self.install('Programs/CoreCut-stage-0123456789ab', '0.2.21')
        foreign = old / 'personal.txt'
        foreign.write_text('stay here')
        self.invoke('upgrade', old, stage, '0.2.21', '0.2.20', expected=1)
        self.assertEqual(foreign.read_text(), 'stay here')
        foreign.unlink()
        self.invoke('upgrade', old, stage, '0.2.21', '0.2.19', expected=1)
        self.invoke('upgrade', old, stage, '0.2.22', '0.2.20', expected=1)
        outside = self.root / 'outside'
        outside.mkdir()
        (outside / 'original').write_text('unchanged')
        _winapi.CreateJunction(str(outside), str(old / 'portable/linked'))
        self.invoke('upgrade', old, stage, '0.2.21', '0.2.20', expected=1)
        self.assertEqual((outside / 'original').read_text(), 'unchanged')
        self.assertEqual((old / 'CoreCut.exe').read_bytes(), (self.build / '0.2.20').read_bytes())
        self.assertFalse(list(old.parent.glob('CoreCut-backup-*')))

    def test_failed_swap_restores_both_folders_and_refuses_existing_backup(self):
        old, stage, backup = (self.root / n for n in ('old', 'stage', 'backup'))
        old.mkdir()
        (old / 'profile').write_text('original')
        self.invoke('fail', old, stage, backup, expected=1)
        self.assertEqual((old / 'profile').read_text(), 'original')
        stage.mkdir()
        (stage / 'replacement').write_text('new')
        self.invoke('fail', old, stage, backup, expected=1)
        self.assertEqual((old / 'profile').read_text(), 'original')
        self.assertEqual((stage / 'replacement').read_text(), 'new')
        self.assertFalse(backup.exists())
        backup.mkdir()
        (backup / 'keep').write_text('existing backup')
        self.invoke('fail', old, stage, backup, expected=1)
        self.assertEqual((backup / 'keep').read_text(), 'existing backup')
        self.assertEqual((old / 'profile').read_text(), 'original')
