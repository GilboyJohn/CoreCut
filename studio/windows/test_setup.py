# SPDX-License-Identifier: AGPL-3.0-or-later
"""The installer must never import personal files from a used portable app."""

import json
from pathlib import Path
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
            with patch.object(setup, 'manifest', return_value={}), \
                    patch.object(setup.subprocess, 'run') as run:
                with self.assertRaisesRegex(ValueError, 'NSIS'):
                    setup.build(base / 'payload', compiler, output)
                run.assert_not_called()
