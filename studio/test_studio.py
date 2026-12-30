"""Library integration checks using temporary folders and synthetic data."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import optics
import make_library
import tomllib


class StudioTests(unittest.TestCase):
    def test_optics_are_distinct_and_have_expected_endpoints(self):
        with TemporaryDirectory() as tmp:
            folder=Path(tmp).resolve()
            optics.generate(folder)
            self.assertEqual(len(list(folder.iterdir())),74)
            for item in folder.iterdir():
                manifest=tomllib.loads((item/'effect.toml').read_text())
                probes=tomllib.loads((item/'fixtures.toml').read_text())['probe']
                self.assertEqual(item.name, manifest['effect']['id'])
                if item.name.startswith('studio.t-'):
                    self.assertEqual(probes[0]['expect'], probes[0]['input'])
                    self.assertEqual(probes[-1]['expect'], probes[-1]['to'])
                    self.assertEqual(len(probes),5)
                else:
                    self.assertEqual(probes[0]['expect'], probes[0]['input'])
                    self.assertEqual(len(probes),3)
                for probe in probes:
                    self.assertAlmostEqual(probe['input'][-1],probe['expect'][-1],delta=.001)

    def test_new_pack_only(self):
        with TemporaryDirectory() as tmp:
            folder=Path(tmp).resolve()
            note=folder/'mine.txt'
            note.write_text('existing')
            with self.assertRaises(FileExistsError):
                make_library.build(folder)
            self.assertEqual(note.read_text(),'existing')

    def test_new_index_detects_altered_audio(self):
        with TemporaryDirectory() as tmp:
            new=Path(tmp).resolve()/'portable'
            data=make_library.build(new)
            self.assertEqual(len(data),1957)
            self.assertEqual(sum(i['probes'] for i in data),560)
            next((new/'sound-effects').glob('*.wav')).write_bytes(b'not a recording')
            with self.assertRaises(ValueError):
                make_library.validate(new)
