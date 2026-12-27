# SPDX-License-Identifier: AGPL-3.0-or-later
"""Synthetic file tests for the private Windows staging helper."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from package_windows import assemble, copy_checked


class PackagingTests(unittest.TestCase):
    def test_preserve_used_folder(self):
        with TemporaryDirectory() as directory:
            dest = Path(directory)
            old = dest / 'settings.json'
            old.write_bytes(b'keep')
            with self.assertRaises(ValueError):
                assemble(dest, dest, dest, dest)
            self.assertEqual(old.read_bytes(), b'keep')

    def test_missing_inputs_create_nothing(self):
        with TemporaryDirectory() as directory:
            base = Path(directory)
            with self.assertRaises(FileNotFoundError):
                assemble(base / 'absent', base, base, base / 'output')
            self.assertFalse((base / 'output').exists())

    def test_copy_never_overwrites(self):
        with TemporaryDirectory() as directory:
            base = Path(directory)
            source = base / 'test'
            target = base / 'copy'
            source.write_bytes(b'first')
            copy_checked(source, target)
            source.write_bytes(b'new')
            with self.assertRaises(FileExistsError):
                copy_checked(source, target)
            self.assertEqual(target.read_bytes(), b'first')


if __name__ == '__main__':
    unittest.main()
