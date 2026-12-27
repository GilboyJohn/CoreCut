# SPDX-License-Identifier: AGPL-3.0-or-later
from copy import deepcopy
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
import json
from zipfile import ZipFile

import update_windows as updater


class UpdateTests(unittest.TestCase):
    @patch.dict(updater.os.environ, {"SystemRoot": "Windows"})
    @patch.object(updater.subprocess, "Popen")
    @patch.object(updater.subprocess, "run")
    def test_launch_requires_windows_trust_and_expected_publisher(self, run, start):
        installed = Path("installed")
        for error in [updater.subprocess.CalledProcessError(1, "verify"),
                      updater.subprocess.TimeoutExpired("verify", 90)]:
            run.side_effect = error
            with self.assertRaisesRegex(ValueError, "left closed"):
                updater.launch(installed)
        run.side_effect = None
        run.return_value.stdout = ""
        with self.assertRaisesRegex(ValueError, "publisher"):
            updater.launch(installed)
        run.return_value.stdout = "CN=Example Studio"
        with self.assertRaisesRegex(ValueError, "publisher"):
            updater.launch(installed, "CN=Another Studio")
        start.assert_not_called()
        updater.launch(installed, "CN=Example Studio")
        self.assertTrue(run.call_args.kwargs["check"])
        self.assertNotIn(str(installed / "CoreCut.exe"), run.call_args.args[0][-1])
        start.assert_called_once_with([str(installed / "CoreCut.exe")], cwd=installed)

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

    def test_marker_alone_cannot_launch(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            for marker in [False, True]:
                if marker:
                    (root / "package.sha256").write_text("a" * 64)
                with self.assertRaisesRegex(ValueError, "Incomplete installation"):
                    updater.verify_install(root, "a" * 64)

    def test_verified_install_reuse_and_changed_runtime(self):
        package = BytesIO()
        with ZipFile(package, "w") as archive:
            for name in ("CoreCut.exe", "avutil-60.dll", "NOTICE.md", "LICENSE",
                         "portable/sound-effects/library.json"):
                archive.writestr("CoreCut/" + name, b"MZ-test")
        data = package.getvalue()
        name = "CoreCut-1.2.3-Windows-x64-Portable.zip"
        url = f"https://github.com/GilboyJohn/CoreCut/releases/download/v1.2.3/{name}"
        item = dict(name=name, browser_download_url=url, digest="sha256:" + sha256(data).hexdigest(),
                    size=len(data), state="uploaded")
        release = dict(tag_name="v1.2.3", draft=False, prerelease=False, assets=[item])
        calls = []

        def respond(request, timeout):
            calls.append(request.full_url)
            if request.full_url == updater.API:
                return BytesIO(json.dumps(release).encode())
            self.assertEqual(request.full_url, url)
            reply = BytesIO(data)
            reply.geturl = lambda: url
            return reply

        with TemporaryDirectory() as folder, patch.object(updater, "urlopen", respond):
            root = Path(folder)
            target = updater.update(root)
            self.assertEqual(target, root / "v1.2.3")
            prefs = target / "portable/settings.json"
            prefs.write_bytes(b'{"dark":true}')
            self.assertEqual(updater.update(root), target)
            self.assertEqual(calls.count(url), 1)
            for filename in ("avutil-60.dll", "CoreCut.exe"):
                file = target / filename
                file.write_bytes(b"MZ-different")
                with self.assertRaisesRegex(ValueError, "libraries changed"):
                    updater.update(root)
                file.write_bytes(b"MZ-test")
            (target / "CoreCut.exe").unlink()
            with self.assertRaisesRegex(ValueError, "Incomplete installation"):
                updater.update(root)
            self.assertEqual(prefs.read_bytes(), b'{"dark":true}')
            self.assertEqual(calls.count(url), 1)
