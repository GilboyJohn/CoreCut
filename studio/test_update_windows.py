# SPDX-License-Identifier: AGPL-3.0-or-later
from copy import deepcopy
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

import update_windows as updater


class UpdateTests(unittest.TestCase):
    def test_stable_asset_only(self):
        name = 'CoreCut-1.2.3-Windows-x64-Portable.zip'
        url = f'https://github.com/GilboyJohn/CoreCut/releases/download/v1.2.3/{name}'
        item = dict(name=name, browser_download_url=url, digest='sha256:' + 'a' * 64, size=8, state='uploaded')
        release = dict(tag_name='v1.2.3', draft=False, prerelease=False, assets=[item])
        self.assertEqual(updater.asset(release), ('v1.2.3', url, 8, 'a' * 64))
        for change in [dict(draft=True), dict(prerelease=True), dict(tag_name='v1.2.3-alpha'),
                       dict(assets=[]), dict(assets=[item, item])]:
            with self.assertRaises(ValueError):
                updater.asset({**release, **change})
        for change in [dict(browser_download_url='https://example.org/' + name),
                       dict(digest='sha256:f'), dict(size=0), dict(state='starter')]:
            bad = deepcopy(release)
            bad['assets'][0].update(change)
            with self.assertRaises(ValueError):
                updater.asset(bad)

    def test_must_match_length_and_digest(self):
        with TemporaryDirectory() as folder:
            digest = sha256(b'original').hexdigest()
            for i, data in enumerate([b'short', b'too long!', b'modified']):
                with self.assertRaises(ValueError):
                    updater.download(BytesIO(data), Path(folder) / str(i), 8, digest)
            updater.download(BytesIO(b'original'), Path(folder) / 'correct', 8, digest)

    def test_unpack_fresh_directory(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            for i, path in enumerate(['CoreCut/../out', 'CoreCut/a:b', '/absolute', 'CoreCut/CON',
                                      r'CoreCut/sub\file', 'BadRoot/other', 'CoreCut/CoreCut.EXE',
                                      'CoreCut/portable/ok.txt']):
                archive = root / f'{i}.zip'
                stage = root / f'{i}'
                with ZipFile(archive, 'w') as z:
                    for f in ['CoreCut.exe', 'LICENSE', 'NOTICE.md', 'portable/sound-effects/library.json']:
                        z.writestr('CoreCut/' + f, b'MZ-test')
                    z.writestr(path, b'data')
                if chr(92) in path:
                    archive.write_bytes(archive.read_bytes().replace(b'sub/file', br'sub\file'))
                if path.endswith('/ok.txt'):
                    updater.unpack(archive, stage)
                    self.assertEqual((stage / 'portable/ok.txt').read_bytes(), b'data')
                else:
                    with self.assertRaises(ValueError, msg=path):
                        updater.unpack(archive, stage)
                self.assertFalse((root / 'out').exists())
