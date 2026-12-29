"""Regression checks for the Studio camera, mask and light packages."""

import math
from pathlib import Path
import re
from tempfile import TemporaryDirectory
import tomllib
import unittest

import camera_fx
import effects
import optics
import transitions


class CameraPackageTests(unittest.TestCase):
    def test_added_once_without_shadowing_the_catalogue(self):
        self.assertEqual(len(camera_fx.EFFECTS), 20)
        self.assertEqual(len(camera_fx.CUTS), 20)
        packages = Path(__file__).resolve().parents[1] / "src/crates/corecut-effects/packages"
        builtins = [tomllib.loads(p.read_text(encoding="utf-8"))["effect"]
                    for p in packages.glob("*/effect.toml")]
        self.assertTrue(builtins)
        old_names = {p["name"].casefold() for p in builtins}
        shots = [*effects.EFFECTS, *optics.LOOKS]
        cuts = [*transitions.CUTS, *optics.CUTS]
        names = [p.title.casefold() for p in shots] + [c.name.casefold() for c in cuts]
        bodies = [p.body.strip() for p in [*shots, *cuts]]
        self.assertEqual(len(bodies), len(set(bodies)))
        for effect in camera_fx.EFFECTS:
            self.assertIn(effect, shots)
            self.assertNotIn(effect.title.casefold(), old_names)
            self.assertEqual(names.count(effect.title.casefold()), 1)
        for cut in camera_fx.CUTS:
            self.assertIn(cut, cuts)
            self.assertNotIn(cut.name.casefold(), old_names)
            self.assertEqual(names.count(cut.name.casefold()), 1)

    def test_gpu_references_cover_every_package(self):
        shots = {fx.slug for fx in camera_fx.EFFECTS}
        cuts = {cut.slug for cut in camera_fx.CUTS}
        self.assertEqual(shots, camera_fx.REFERENCE.keys())
        self.assertEqual(shots, camera_fx.MAXIMUM.keys())
        self.assertEqual(cuts, camera_fx.INTERIOR.keys())
        for effect in camera_fx.EFFECTS:
            with self.subTest(name=effect.title):
                cases = tomllib.loads(effects.fixtures(effect))["probe"]
                self.assertEqual(cases[0]["expect"], cases[0]["input"])
                self.assertEqual(cases[1]["expect"], camera_fx.REFERENCE[effect.slug])
                self.assertEqual(cases[2]["expect"], camera_fx.MAXIMUM[effect.slug])
                for case in cases:
                    self.assertEqual(case["expect"][-1], case["input"][-1])
                    self.assertTrue(all(map(math.isfinite, case["expect"])))
        for cut in camera_fx.CUTS:
            with self.subTest(name=cut.name):
                cases = tomllib.loads(transitions.fixtures(cut))["probe"]
                self.assertEqual([c["progress"] for c in cases], [0, .32, .5, .68, 1])
                self.assertEqual(cases[0]["expect"], cases[0]["input"])
                self.assertEqual(cases[-1]["expect"], cases[-1]["to"])
                self.assertEqual([c["expect"][:3] for c in cases[1:4]],
                                 camera_fx.INTERIOR[cut.slug])
                for case in cases:
                    self.assertTrue(all(map(math.isfinite, case["expect"])))
                    self.assertEqual(case["expect"][-1], 1)

    def test_generated_controls_and_safe_boundaries(self):
        expected = {p.identifier for p in camera_fx.EFFECTS}
        expected.update(c.package_id for c in camera_fx.CUTS)
        with TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            optics.generate(root)
            for identifier in sorted(expected):
                with self.subTest(package=identifier):
                    package = root / identifier
                    doc = tomllib.loads((package / "effect.toml").read_text(encoding="utf-8"))
                    code = (package / "effect.wgsl").read_text(encoding="utf-8")
                    self.assertEqual(doc["effect"]["id"], identifier)
                    keys = [p["key"] for p in doc["param"]]
                    self.assertEqual(len(keys), len(set(keys)))
                    self.assertEqual(set(keys), set(re.findall(r"params\.(\w+)", code)))
                    for control in doc["param"]:
                        self.assertTrue(control["label"].strip())
                        self.assertLess(control["min"], control["max"])
                        self.assertLessEqual(control["min"], control["default"])
                        self.assertLessEqual(control["default"], control["max"])
                    if identifier.startswith("studio.t-"):
                        self.assertEqual(doc["transition"]["fallback"], "cross-fade")
                        self.assertTrue(0 < doc["card"]["progress"] < 1)
                        self.assertIn("if (progress <= 0.0) { return from_at(uv); }", code)
                        self.assertIn("if (progress >= 1.0) { return to_at(uv); }", code)
                        self.assertNotIn("frame.time", code)
                    else:
                        self.assertEqual(keys[0], "amount")
                        self.assertIn("if (amount == 0.0) { return base; }", code)
                        self.assertIn("return vec4f(mix(base.rgb, paint, amount), base.a);", code)
                        if "speed" in keys:
                            self.assertIn("frame.time * speed", code)


if __name__ == "__main__":
    unittest.main()
