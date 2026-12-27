"""Tests for the transition generator. Run with Python 3.11+ for tomllib."""

from pathlib import Path
from tempfile import TemporaryDirectory
import re
import runpy
import tomllib
import unittest


module = runpy.run_path(str(Path(__file__).with_name("transitions.py")))
cuts = module["CUTS"]


class TransitionTests(unittest.TestCase):
    def test_catalogue(self):
        self.assertGreaterEqual(len(cuts), 25)
        for key in ("package_id", "name", "body"):
            self.assertEqual(len({getattr(cut, key) for cut in cuts}), len(cuts))
        for cut in cuts:
            with self.subTest(cut=cut.name):
                self.assertRegex(cut.package_id, r"^studio\.t-[a-z0-9]+(-[a-z0-9]+)*$")
                manifest = tomllib.loads(module["manifest"](cut, 100))
                self.assertEqual(manifest["format"], 2)
                self.assertEqual(manifest["effect"]["kind"], "transition")
                self.assertEqual(manifest["effect"]["id"], cut.package_id)
                self.assertEqual(manifest["transition"]["entry"], "effect.wgsl")
                self.assertEqual(manifest["transition"]["fallback"], "cross-fade")
                self.assertTrue(0 < manifest["card"]["progress"] < 1)

    def test_controls_are_live_and_in_bounds(self):
        for cut in cuts:
            with self.subTest(cut=cut.name):
                params = tomllib.loads(module["manifest"](cut, 100))["param"]
                self.assertGreaterEqual(len(params), 2)
                keys = {param["key"] for param in params}
                self.assertEqual(len(keys), len(params))
                self.assertEqual(keys, set(re.findall(r"params\.(\w+)", cut.body)))
                for knob in params:
                    self.assertLessEqual(knob["min"], knob["default"])
                    self.assertLessEqual(knob["default"], knob["max"])
                    self.assertGreater(knob["max"], knob["min"])

    def test_probes_cover_the_cut(self):
        self.assertEqual(set(module["INTERIOR"]), {cut.slug for cut in cuts})
        for cut in cuts:
            with self.subTest(cut=cut.name):
                probes = tomllib.loads(module["fixtures"](cut))["probe"]
                self.assertEqual([p["progress"] for p in probes], [0, 0.32, 0.5, 0.68, 1])
                self.assertEqual([p["at"] for p in probes[1:4]], ["min", "default", "max"])
                self.assertEqual(probes[0]["input"], probes[0]["expect"])
                self.assertEqual(probes[-1]["to"], probes[-1]["expect"])
                for probe in probes:
                    self.assertEqual(len(probe["expect"]), 4)
                    self.assertEqual(probe["expect"][3], 1)

    def test_repeatable_install_preserves_unrelated_files(self):
        with TemporaryDirectory() as root:
            out = Path(root).resolve()
            note = out / "unrelated.txt"
            note.write_bytes(b"keep")

            def rendered():
                self.assertEqual(module["generate"](out), len(cuts))
                return {
                    p.relative_to(out): (p.read_bytes(), p.stat().st_mtime_ns)
                    for p in out.glob("studio.t-*/*")
                }

            first = rendered()
            self.assertEqual(len(first), 3 * len(cuts))
            self.assertEqual(first, rendered())
            self.assertEqual(note.read_bytes(), b"keep")
        with self.assertRaises(ValueError):
            module["generate"](Path("relative"))


if __name__ == "__main__":
    unittest.main()
