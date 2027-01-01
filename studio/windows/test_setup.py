# SPDX-License-Identifier: AGPL-3.0-or-later
"""The installer must never import personal files from a used portable app."""

import io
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
                for idx in range(70):
                    group = path / f'portable/effects/studio.{category}-{idx}'
                    group.mkdir(parents=True)
                    for name in ('effect.toml', 'effect.wgsl', 'fixtures.toml'):
                        (group / name).write_bytes(b'fixture')
            bank = path / 'portable/sound-effects'
            bank.mkdir(parents=True)
            sounds = []
            for idx in range(1465):
                sample = bank / f'studio-test-{idx:012x}.wav'
                sample.write_bytes(b'fixture')
                sounds.append({'file': sample.name, 'sha256': setup.sha256(sample)})
            (bank / 'library.json').write_text(json.dumps({'sounds': sounds}), encoding='utf8')
            self.assertEqual(len(setup.manifest(path)), 1903)
            # A legacy tree remains readable, but must not create a new installer.
            with self.assertRaisesRegex(ValueError, 'offline caption'):
                setup.manifest(path, require_captions=True)
            model, notice = [path / name for name in setup.CAPTION_FILES]
            model.parent.mkdir()
            reviewed = {}
            for target in (model, notice):
                target.write_bytes(b'synthetic fixture')
                reviewed[target.relative_to(path).as_posix()] = setup.sha256(target)
            with patch.object(setup, 'CAPTION_FILES', reviewed):
                with self.assertRaisesRegex(ValueError, 'sound files'):
                    setup.manifest(path, require_captions=True)
                for idx in range(1465, 1817):
                    sample = bank / f'studio-test-{idx:012x}.wav'
                    sample.write_bytes(b'fixture')
                    sounds.append({'file': sample.name, 'sha256': setup.sha256(sample)})
                (bank / 'library.json').write_text(json.dumps({'sounds': sounds}), encoding='utf8')
                self.assertEqual(len(setup.manifest(path, require_captions=True)), 2257)
                for target in (model, notice):
                    with self.subTest(target=target.name):
                        target.write_bytes(b'wrong contents')
                        with self.assertRaisesRegex(ValueError, 'offline caption'):
                            setup.manifest(path)
                        target.unlink()
                        with self.assertRaisesRegex(ValueError, 'offline caption'):
                            setup.manifest(path)
                        target.write_bytes(b'synthetic fixture')
            model.unlink()
            notice.unlink()
            card = path / 'portable/cards/card.jpg'
            card.parent.mkdir()
            card.write_bytes(b'factory')
            reviewed = {'portable/cards/card.jpg': setup.sha256(card)}
            with patch.object(setup, 'reviewed_cards', return_value=reviewed):
                self.assertEqual(len(setup.manifest(path)), 2256)
                extra = card.parent / 'personal.jpg'
                extra.write_bytes(b'other')
                with self.assertRaisesRegex(ValueError, 'effect previews'):
                    setup.manifest(path)
                extra.unlink()
                card.write_bytes(b'other')
                with self.assertRaisesRegex(ValueError, 'effect previews'):
                    setup.manifest(path)
            card.unlink()
            marker = path / '.corecut-installed'
            marker.write_bytes(str(path).encode('utf-16-le'))
            self.assertEqual(len(setup.manifest(path, installed=True)), 2255)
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
            inventory = {'CoreCut.exe': 'fixture'}
            with patch.object(setup, 'manifest', return_value=inventory), \
                    patch.object(setup.subprocess, 'run') as run:
                with self.assertRaisesRegex(ValueError, 'font notices'):
                    setup.build(base / 'payload', compiler, output, development=True)
                inventory['licenses/title-fonts.txt'] = 'incorrect'
                with self.assertRaisesRegex(ValueError, 'font notices'):
                    setup.build(base / 'payload', compiler, output, development=True)
                inventory['licenses/title-fonts.txt'] = setup.sha256(
                    setup.ROOT / 'mobile/www/title-fonts.txt')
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
        # Detection compares actual product versions, never a list of
        # folder names to edit on every release. Silent mode must still
        # reject existing folders and never run interactive migration.
        self.assertNotIn('FindPrevious', script)
        self.assertIn('IfSilent 0 interactive', script)
        self.assertIn(r'CoreCutTransfer.exe" detect "${VERSION}"', script)
        self.assertIn('StrCpy $Migrate 2', script)
        self.assertIn(r'CoreCutTransfer.exe" prepare "$OldFolder" "${VERSION}"', script)
        self.assertIn(r'CoreCutTransfer.exe" upgrade "$OldFolder" "$INSTDIR"', script)
        self.assertIn('StrCpy $INSTDIR $OldFolder', script)
        section = script.split('Section "CoreCut"', 1)[1].split('SectionEnd', 1)[0]
        self.assertLess(section.index('Call CheckDestination'), section.index('File /r'))
        self.assertLess(section.index('FileWriteUTF16LE'), section.index('IfSilent done'))
        self.assertLess(section.index('IfSilent done'), section.index('exe" upgrade'))
        self.assertIn('StrCmp $Migrate 1 0 shortcut', script)
        self.assertIn(r'CoreCutTransfer.exe" copy "$OldFolder" "$INSTDIR"', script)
        self.assertIn(r'CoreCutTransfer.exe" link "$OldFolder" "$INSTDIR"', script)
        self.assertNotIn('powershell.exe', script.lower())
        self.assertNotIn('-executionpolicy', script.lower())

    def test_untrusted_transfer_compiler_is_never_run(self):
        with patch.dict(setup.os.environ, SystemRoot='Windows'), \
                patch.object(setup, 'authenticode') as read, patch.object(setup.subprocess, 'run') as run:
            for info in (dict(status='NotSigned'), dict(status='Valid', subject='CN=Example')):
                read.return_value = info
                with self.assertRaisesRegex(ValueError, 'C# compiler'):
                    setup.compile_transfer(Path('unused'))
            run.assert_not_called()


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

    def test_manual_release_rejects_implicit_or_mixed_modes(self):
        options = dict(manual_sha256=self.files[self.editor],
                       installer_sha256=self.files[self.setup])
        with patch.object(setup, 'manifest', return_value=self.inventory), \
                patch.object(setup.subprocess, 'run') as run:
            with self.assertRaisesRegex(ValueError, 'smoke test'):
                setup.verify(self.base, self.setup, **options)
            for other in ({'development': True}, {'publisher': self.publisher},
                          {'signtool': Path('signtool.exe')}, {'installer_sha256': None},
                          {'manual_sha256': None}):
                with self.subTest(other=other), self.assertRaises(ValueError):
                    setup.verify(self.base, self.setup, self.trial, **(options | other))
            for version in ('0.2.21', '0.2.23'):
                with self.subTest(version=version), patch.object(setup, 'workspace_version', return_value=version):
                    with self.assertRaisesRegex(ValueError, r'only to 0\.2\.22'):
                        setup.verify(self.base, self.setup, self.trial, **options)
            run.assert_not_called()

    def test_manual_flag_is_exact_and_unavailable_to_signature_verification(self):
        digest = self.files[self.editor]
        build = ['setup.py', 'build', '--payload', str(self.base), '--nsis', 'compiler.zip',
                 '--output', 'CoreCut-0.2.22-Windows-x64-Setup.exe']
        signatures = ['setup.py', 'verify-signatures', '--publisher', self.publisher,
                      '--payload', str(self.base), '--installer', str(self.setup)]
        manual = ['--manual-unsigned-0.2.22', digest]
        trial = ['setup.py', 'verify', '--payload', str(self.base), '--installer', str(self.setup),
                 '--destination', str(self.trial), '--installer-sha256', self.files[self.setup]]
        with patch.object(setup.sys, 'platform', 'win32'), patch.object(setup, 'build') as pack, \
                patch.object(setup, 'verify') as verify, patch.object(setup.sys, 'stderr', io.StringIO()):
            for args in (build + ['--manual-unsigned-0.2.21', digest],
                         build + ['--manual-unsigned-0.2.23', digest],
                         trial + ['--manual-unsigned-0.2.21', digest],
                         trial + ['--manual-unsigned-0.2.23', digest],
                         trial + ['--manual-unsigned-0.2.2', digest],
                         build + ['--manual-unsigned', digest],
                         build + manual + ['--publisher', self.publisher],
                         signatures + manual):
                with self.subTest(args=args), patch.object(setup.sys, 'argv', args):
                    with self.assertRaises(SystemExit) as rejected:
                        setup.main()
                    self.assertEqual(rejected.exception.code, 2)
            pack.assert_not_called()
            verify.assert_not_called()
            with patch.object(setup.sys, 'argv', build + manual):
                setup.main()
            pack.assert_called_once()
            self.assertEqual(pack.call_args.kwargs['manual_sha256'], digest)
            self.assertFalse(pack.call_args.kwargs['development'])
            self.assertIsNone(pack.call_args.kwargs['publisher'])
            with patch.object(setup.sys, 'argv', trial + manual):
                setup.main()
            verify.assert_called_once()
            self.assertEqual(verify.call_args.kwargs['manual_sha256'], digest)
            self.assertEqual(verify.call_args.kwargs['installer_sha256'], self.files[self.setup])
            self.assertFalse(verify.call_args.kwargs['development'])
            self.assertIsNone(verify.call_args.kwargs['publisher'])

    def test_manual_release_checks_both_files_and_rejects_development_setup(self):
        manual = self.setup.with_name('CoreCut-0.2.22-Windows-x64-Setup.exe')
        manual.write_bytes(self.setup.read_bytes())
        editor_hash = self.files[self.editor]
        installer_hash = self.files[self.setup]
        info = dict(status='NotSigned', subject=None, timestamped=False,
                    description='CoreCut 0.2.22 unsigned setup for manual installation', version='0.2.22')
        with patch.object(setup, 'workspace_version', return_value='0.2.22'), \
                patch.object(setup, 'manifest', return_value=self.inventory), \
                patch.object(setup, 'authenticode') as read, \
                patch.object(setup.subprocess, 'run') as run:
            for edit, install, editor_info, setup_info in (
                ('0' * 64, installer_hash, info, info),
                (editor_hash, '1' * 64, info, info),
                (editor_hash, installer_hash, self.valid, info),
                (editor_hash, installer_hash, info | {'version': '0.2.21'}, info),
                (editor_hash, installer_hash, info, info | {'version': '0.2.21'}),
                (editor_hash, installer_hash, info | {'version': None}, info),
                (editor_hash, installer_hash, info, info | {'version': '0.2.22-beta'}),
                (editor_hash, installer_hash, info, info | {'status': 'HashMismatch'}),
                (editor_hash, installer_hash, info, info | {'description': 'Development'}),
                (editor_hash, installer_hash, info, info | {
                    'description': 'CoreCut 0.2.21 unsigned setup for manual installation'}),
            ):
                read.side_effect = [editor_info, setup_info]
                with self.assertRaises(ValueError):
                    setup.verify(self.base, manual, self.trial, manual_sha256=edit,
                                 installer_sha256=install)
                run.assert_not_called()
            read.side_effect = [info, info]
            run.side_effect = [subprocess.CompletedProcess([], 0), subprocess.CompletedProcess([], 5)]
            setup.verify(self.base, manual, self.trial, manual_sha256=editor_hash.upper(),
                         installer_sha256=installer_hash)
            self.assertEqual(run.call_count, 2)
            self.assertIn('/DEST=', run.call_args.args[0])

    def test_manual_check_detects_changes_during_inspection(self):
        def replace_editor(path):
            path.write_bytes(b'changed')
            return dict(status='NotSigned', subject=None, timestamped=False, version='0.2.22')

        with patch.object(setup, 'workspace_version', return_value='0.2.22'), \
                patch.object(setup, 'authenticode', side_effect=replace_editor):
            with self.assertRaisesRegex(ValueError, 'changed during inspection'):
                setup.check_manual(self.editor, self.files[self.editor])
