# SPDX-License-Identifier: AGPL-3.0-or-later
"""The installer must never import personal files from a used portable app."""

import json
from pathlib import Path
import subprocess
import tempfile
import tomllib
import unittest
from unittest.mock import patch

from . import setup


class WindowsSetupTests(unittest.TestCase):
    def test_inventory_and_used_folder(self):
        # Mirror the release inventory with tiny synthetic files.
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            for filename in setup.ROOT_FILES | {'licenses/component.txt', 'licenses/README.txt'}:
                file = path / filename
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(b'fixture')
            for category in ('t', 'v'):
                for idx in range(50):
                    group = path / f'portable/effects/studio.{category}-{idx}'
                    group.mkdir(parents=True)
                    for name in ('effect.toml', 'effect.wgsl', 'fixtures.toml'):
                        (group / name).write_bytes(b'fixture')
            bank = path / 'portable/sound-effects'
            bank.mkdir(parents=True)
            sounds = []
            for idx in range(153):
                sample = bank / f'studio-test-{idx:012x}.wav'
                sample.write_bytes(b'fixture')
                sounds.append({'file': sample.name, 'sha256': setup.sha256(sample)})
            (bank / 'library.json').write_text(json.dumps({'sounds': sounds}), encoding='utf8')
            self.assertEqual(len(setup.manifest(path)), 471)
            marker = path / '.corecut-installed'
            marker.write_bytes(str(path).encode('utf-16-le'))
            self.assertEqual(len(setup.manifest(path, installed=True)), 471)
            with self.assertRaises(ValueError):
                setup.manifest(path)
            marker.write_bytes(str(path.parent).encode('utf-16-le'))
            with self.assertRaisesRegex(ValueError, 'marker'):
                setup.manifest(path, installed=True)
            marker.unlink()
            notice = path / 'licenses/README.txt'
            notice.unlink()
            with self.assertRaisesRegex(ValueError, 'notices missing'):
                setup.manifest(path)
            notice.write_bytes(b'\x00')
            with self.assertRaisesRegex(ValueError, 'plain-text'):
                setup.manifest(path)
            notice.write_bytes(b'fixture')

            for rel in ('portable/settings.json', 'notes.md', 'licenses/unsafe.exe'):
                extra = path / rel
                extra.write_bytes(b'private')
                with self.assertRaises(ValueError):
                    setup.manifest(path)
                extra.unlink()

            sample.write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'Sound manifest mismatch'):
                setup.manifest(path)

    def test_no_existing_or_nested_outputs(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            dest = base / 'used'
            dest.mkdir()
            source = base / 'payload'
            source.mkdir()
            for bad in (dest, source / 'setup.exe', setup.HERE / 'build.exe', Path('relative')):
                with self.assertRaises(ValueError):
                    setup.require_fresh(bad, source)
            setup.require_fresh(base / 'fresh', source)

    def test_bad_compiler_never_runs(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            compiler = base / 'nsis.zip'
            compiler.write_bytes(b'unexpected content')
            with (setup.ROOT / 'src/Cargo.toml').open('rb') as cargo:
                version = tomllib.load(cargo)['workspace']['package']['version']
            output = base / f'CoreCut-{version}-Windows-x64-Setup.exe'
            with patch.object(setup, 'manifest', return_value={'CoreCut.exe': 'fixture'}), \
                    patch.object(setup.subprocess, 'run') as run:
                with self.assertRaisesRegex(ValueError, 'NSIS'):
                    setup.build(base / 'payload', compiler, output, development=True)
                run.assert_not_called()

    def test_shortcut_is_interactive_and_launch_requires_confirmation(self):
        script = (setup.HERE / 'setup.nsi').read_text(encoding='utf8')
        finish = script.split('!insertmacro MUI_PAGE_FINISH', 1)[0]
        self.assertIn('!define MUI_FINISHPAGE_RUN_NOTCHECKED', finish)
        self.assertIn('!define MUI_FINISHPAGE_RUN_FUNCTION LaunchCoreCut', finish)
        for callback in ('LaunchCoreCut', 'StartMenuLink'):
            self.assertIn(f'Function {callback}\n  IfSilent done', script)
        self.assertIn('SetShellVarContext current', script)
        self.assertIn(r'$SMPROGRAMS\CoreCut.lnk', script)
        self.assertIn('Call StartMenuLink', script)
        self.assertIn('StrCpy $Migrate 0', script)
        self.assertIn('!insertmacro FindPrevious "0.2.14"', script)
        self.assertIn('!insertmacro FindPrevious "0.2.15"', script)
        self.assertIn('IfSilent done\n  InitPluginsDir', script)
        self.assertIn('StrCmp $Migrate 1 0 shortcut', script)


class WindowsSigningTests(unittest.TestCase):
    publisher = 'CN=Example Studio, O=Example Studio, C=US'

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / 'payload'
        self.base.mkdir()
        self.editor = self.base / 'CoreCut.exe'
        self.editor.write_bytes(b'editor')
        self.setup = self.base.parent / 'Setup.exe'
        self.setup.write_bytes(b'setup')
        self.trial = self.base.parent / 'Trial folder'
        self.files = {p: setup.sha256(p) for p in (self.editor, self.setup)}
        self.inventory = {'CoreCut.exe': self.files[self.editor]}
        self.valid = dict(status='Valid', kind='Authenticode', timestamped=True,
                          subject=self.publisher, issuer='CN=Example CA')

    def test_explicit_private_build_or_publisher_required(self):
        with patch.object(setup.subprocess, 'run') as run:
            for options in ({}, {'publisher': ' '}, {'development': True, 'publisher': self.publisher},
                            {'development': True, 'signtool': Path('signtool.exe')}):
                with self.assertRaises(ValueError):
                    setup.check_signatures(self.files, **options)
            with self.assertRaises(ValueError):
                setup.verify(self.base, self.setup, development=True)
            with self.assertRaisesRegex(ValueError, 'separate installer'):
                setup.verify(self.base, self.editor, publisher=self.publisher)
            setup.check_signatures(self.files, development=True)
            run.assert_not_called()

    def test_reject_invalid_trust_and_unexpected_publishers_before_launch(self):
        with patch.object(setup, 'manifest', return_value=self.inventory), \
                patch.object(setup, 'windows_signtool', return_value=Path('signtool.exe')), \
                patch.object(setup, 'authenticode') as read, \
                patch.object(setup.subprocess, 'run') as run:
            for invalid in (dict(status='NotSigned'), dict(status='HashMismatch'),
                            dict(kind='Catalog'), dict(timestamped=False),
                            dict(issuer=self.publisher), dict(subject='CN=Other')):
                for position in (0, 1):
                    with self.subTest(invalid=invalid, position=position):
                        signatures = [self.valid, self.valid]
                        signatures[position] = {**self.valid, **invalid}
                        read.side_effect = signatures
                        run.reset_mock()
                        with self.assertRaises(ValueError):
                            setup.verify(self.base, self.setup, self.trial, publisher=self.publisher)
                        self.assertEqual(run.call_count, position)
                        for call in run.call_args_list:
                            self.assertEqual(call.args[0][0], 'signtool.exe')

    def test_checks_both_files_and_rejects_warnings_or_changed_bytes(self):
        with patch.object(setup, 'manifest', return_value=self.inventory), \
                patch.object(setup, 'windows_signtool', return_value=Path('signtool.exe')), \
                patch.object(setup, 'authenticode', return_value=self.valid), \
                patch.object(setup.subprocess, 'run') as run:
            setup.verify(self.base, self.setup, publisher=self.publisher)
            self.assertEqual(run.call_count, 2)
            for path, call in zip(self.files, run.call_args_list):
                self.assertEqual(call.args[0], ['signtool.exe', 'verify', '/pa', '/all', '/tw', str(path)])
                self.assertTrue(call.kwargs['check'])
            run.side_effect = subprocess.CalledProcessError(2, 'signtool')
            with self.assertRaises(subprocess.CalledProcessError):
                setup.check_signatures(self.files, publisher=self.publisher)
            run.side_effect = None
            self.editor.write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'changed'):
                setup.check_signatures(self.files, publisher=self.publisher)

    def test_reject_untrusted_signing_tool(self):
        with patch.object(setup, 'authenticode', return_value=self.valid):
            for path in (Path('signtool.exe'), self.base / 'signtool.exe'):
                with self.assertRaisesRegex(ValueError, 'Microsoft Windows SDK'):
                    setup.windows_signtool(path)
