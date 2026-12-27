# SPDX-License-Identifier: AGPL-3.0-or-later
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from . import sign


class SigningTests(unittest.TestCase):
    def setUp(self):
        scratch = TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.folder = Path(scratch.name)
        self.source = self.folder / 'engine.exe'
        self.source.write_bytes(b'unsigned fixture')
        self.output = self.folder / 'CoreCut.exe'
        self.tool = self.folder / 'signtool.exe'
        self.subject = 'CN=Example Studio'
        self.thumb = '1' * 40

    def run_sign(self):
        return sign.sign(self.source, self.output, self.thumb, self.subject, self.tool)

    def test_invalid_certificate_identity(self):
        for thumb, name in [('', self.subject), ('X' * 40, self.subject), (self.thumb, '  ')]:
            with self.assertRaises(ValueError):
                sign.check_certificate(thumb, name)

    def test_never_overwrite_destination(self):
        self.output.write_bytes(b'older release')
        with self.assertRaises(ValueError):
            self.run_sign()
        self.assertEqual(self.output.read_bytes(), b'older release')

    @patch.object(sign, 'check_certificate', side_effect=ValueError('wrong certificate'))
    def test_missing_certificate(self, check):
        with self.assertRaisesRegex(ValueError, 'wrong certificate'):
            self.run_sign()
        check.assert_called_once_with(self.thumb, self.subject)
        self.assertFalse(self.output.exists())

    @patch.object(sign, 'check_certificate')
    @patch.object(sign.setup, 'windows_signtool')
    @patch.object(sign.setup, 'authenticode')
    @patch.object(sign.setup, 'check_signatures')
    @patch.object(subprocess, 'run')
    def test_publish_only_after_verified_timestamp(self, run, verify, inspect, sdk, cert):
        sdk.return_value = self.tool
        inspect.return_value = {'status': 'Valid'}
        with self.assertRaisesRegex(ValueError, 'unsigned'):
            self.run_sign()
        run.assert_not_called()

        def simulate(argv, **options):
            self.assertEqual(argv[:4], [str(self.tool), 'sign', '/s', 'My'])
            self.assertEqual(argv[argv.index('/sha1') + 1], self.thumb)
            for flag in ('/fd', '/td'):
                self.assertEqual(argv[argv.index(flag) + 1], 'SHA256')
            self.assertIn('/tr', argv)
            self.assertTrue(options['check'])
            Path(argv[-1]).write_bytes(b'new fixture')

        inspect.return_value = {'status': 'NotSigned'}
        run.side_effect = simulate
        verify.side_effect = ValueError('no timestamp')
        with self.assertRaisesRegex(ValueError, 'no timestamp'):
            self.run_sign()
        self.assertFalse(self.output.exists())
        self.assertEqual(list(self.folder.iterdir()), [self.source])
        verify.side_effect = None
        self.assertEqual(self.run_sign(), sign.setup.sha256(self.output))
        self.assertEqual(verify.call_args.kwargs['publisher'], self.subject)
        self.assertEqual(self.source.read_bytes(), b'unsigned fixture')
        self.assertEqual(self.output.read_bytes(), b'new fixture')
