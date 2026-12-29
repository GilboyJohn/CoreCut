"""Prove the standalone archive excludes every unmarked entry."""
# SPDX-License-Identifier: AGPL-3.0-or-later
import csv
import hashlib
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

from export_cc0 import export, safe_part


class ExportTests(unittest.TestCase):
    def test_unsafe_names_are_rejected(self):
        for label in ('..', '/abs', 'a\\b', '=value', 'NUL', 'COM1', 'Track.', 'song '):
            with self.subTest(label=label), self.assertRaises(ValueError):
                safe_part(label)

    def test_exclusion_and_no_clobber(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            # Small fixture bodies stand in for the independently checked PCM.
            rows = [{'id': 'unmarked', 'file': 'do-not-read.wav'}]
            for i in range(1312):
                data = str(i).encode('ascii')
                key = f'studio-fx-test-{i}'
                filename = key + '-123456789abc.wav'
                (root/filename).write_bytes(data)
                rows.append(dict(id=key, file=filename, category='Sound', name=f'Sample {i}',
                                 kind='sfx', license='CC0-1.0', duration=.5, tags=['test'],
                                 sha256=hashlib.sha256(data).hexdigest()))
            index = root/'library.json'
            index.write_text(json.dumps(dict(sounds=rows)), encoding='utf8')
            dest = root/'audio.zip'
            self.assertEqual(export(root, dest), 1312)
            with ZipFile(dest) as archive:
                self.assertEqual(len(archive.namelist()), 1314)
                csv_rows = list(csv.DictReader(io.StringIO(archive.read('catalog.csv').decode('utf8'))))
                self.assertEqual(len(csv_rows), 1312)
                self.assertTrue(all(x['ID'] != 'unmarked' for x in csv_rows))
                self.assertEqual(archive.read(csv_rows[-1]['Path']), b'1311')
            with self.assertRaises(FileExistsError):
                export(root, dest)
            (root/rows[1]['file']).write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError, 'Changed sound'):
                export(root, root/'changed.zip')


if __name__ == '__main__':
    unittest.main()
