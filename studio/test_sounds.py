"""Regression checks for rendered sound packs. Requires NumPy."""
import hashlib
import json
from pathlib import Path
import re
import sys
import unittest
import wave
import numpy as np
import sounds


class PackTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        supplied = globals().get('destination')
        if not supplied:
            from tempfile import TemporaryDirectory
            temp = TemporaryDirectory()
            cls.addClassCleanup(temp.cleanup)
            cls.root = Path(temp.name)
            sounds.render(cls.root)
        else:
            cls.root = Path(supplied)
        cls.index=json.loads((cls.root/'library.json').read_text(encoding='utf-8'))
        cls.rows=cls.index['sounds']

    def test_inventory(self):
        self.assertEqual(self.index['version'],1)
        self.assertEqual(len(self.rows),1817)
        self.assertEqual(len(set(r['category'] for r in self.rows[:153])),15)
        for r in self.rows:
            if r.get('kind') in ('sfx','music'):
                self.assertEqual(r['license'],'CC0-1.0')
            else:
                self.assertNotIn('license',r)
        self.assertEqual(sum(r.get('kind')=='music' for r in self.rows),192)
        self.assertEqual(sum(r.get('kind')=='sfx' for r in self.rows),1472)
        self.assertEqual(len({r['category'] for r in self.rows[153:]}),47)
        for field in ('id','file','name','sha256'):
            self.assertEqual(len(set(r[field] for r in self.rows)),len(self.rows))
        self.assertEqual({x.name for x in self.root.glob('*.wav')},{r['file'] for r in self.rows})
        for r in self.rows:
            self.assertRegex(r['id'],r'^studio-[a-z0-9-]+$')
            self.assertTrue(re.fullmatch(r'studio-[a-z0-9-]+-[a-f0-9]{12}\.wav',r['file']))
            self.assertTrue(all(tag.strip() for tag in r['tags']))
            self.assertLessEqual(len('portable/sound-effects/'+r['file']),90)

    def test_all_waveforms_and_peaks(self):
        for row in self.rows:
            with self.subTest(sound=row['name']):
                p=self.root/row['file']
                self.assertFalse(p.is_symlink())
                self.assertEqual(hashlib.sha256(p.read_bytes()).hexdigest(),row['sha256'])
                with wave.open(str(p),'rb') as stream:
                    self.assertEqual((stream.getsampwidth(),stream.getnchannels(),stream.getframerate()),(2,2,48000))
                    n=stream.getnframes()
                    self.assertAlmostEqual(row['duration'],n/48000)
                    pcm=np.frombuffer(stream.readframes(n),'<i2').reshape(-1,2).astype(float)
                self.assertEqual(len(pcm),n)
                self.assertTrue(np.all(pcm[[0,-1]]==0))
                self.assertGreater(np.abs(pcm).max(),3200)
                self.assertLess(np.abs(pcm).max(),23000)
                self.assertLess(float(np.abs(pcm.mean(axis=0)).max()),150)
                envelope=np.array([np.abs(part).max() for part in np.array_split(pcm,64)])
                np.testing.assert_allclose(envelope/envelope.max(),row['bars'],atol=.000051)
                self.assertIn(hashlib.sha256(pcm.astype('<i2').tobytes()).hexdigest()[:12],p.name)

    def test_no_overwrite(self):
        with self.assertRaises(FileExistsError):
            sounds.render(self.root)

if __name__=='__main__':
    destination=sys.argv.pop(1) if len(sys.argv)>1 else None
    unittest.main()
