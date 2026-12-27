"""Generator tests. Run with Python 3.11+ for tomllib."""

import math
from pathlib import Path
import re
import runpy
import tempfile
import tomllib
import unittest


generator = runpy.run_path(str(Path(__file__).with_name("effects.py")))
effects = generator["EFFECTS"]
generate = generator["generate"]


class VideoEffectTests(unittest.TestCase):
    def test_unique_effects(self):
        self.assertGreaterEqual(len(effects), 30)
        for key in ("identifier", "title", "body", "description"):
            self.assertEqual(len(effects), len({getattr(fx, key) for fx in effects}))
        for fx in effects:
            with self.subTest(name=fx.title):
                self.assertRegex(fx.identifier, r"^studio\.v-[a-z][a-z0-9-]+$")
                self.assertTrue(fx.category.strip())
                self.assertGreaterEqual(len(fx.controls), 3)

    def test_package_contract(self):
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch).resolve()
            generate(root)
            self.assertEqual({fx.identifier for fx in effects}, {p.name for p in root.iterdir()})
            for fx in effects:
                with self.subTest(name=fx.title):
                    package = root / fx.identifier
                    self.assertEqual(
                        {"effect.toml", "effect.wgsl", "fixtures.toml"},
                        {p.name for p in package.iterdir()},
                    )
                    config = tomllib.loads((package / "effect.toml").read_text(encoding="utf8"))
                    self.assertEqual(config["format"], 2)
                    self.assertEqual(config["effect"]["id"], fx.identifier)
                    self.assertEqual(config["effect"]["intensity"], "amount")
                    self.assertEqual(config["effect"]["kind"], "effect")
                    code = (package / config["wgsl"]["entry"]).read_text(encoding="utf8")
                    keys = [p["key"] for p in config["param"]]
                    self.assertEqual(len(keys), len(set(keys)))
                    self.assertEqual(set(keys), set(re.findall(r"params\.(\w+)", code)))
                    self.assertIn("if (amount == 0.0) { return base; }", code)
                    for control in config["param"]:
                        self.assertTrue(control["label"])
                        self.assertLess(control["min"], control["default"])
                        self.assertLessEqual(control["default"], control["max"])
                        key = control["key"]
                        self.assertGreaterEqual(len(re.findall(rf"\b{key}\b", code)), 4)
                    checks = tomllib.loads((package / "fixtures.toml").read_text(encoding="utf8"))
                    probes = checks["probe"]
                    self.assertEqual(probes[0]["at"], "min")
                    self.assertEqual(probes[0]["input"], probes[0]["expect"])
                    self.assertGreaterEqual(len(probes), 2)
                    for case in probes:
                        self.assertTrue(all(math.isfinite(x) for x in case["expect"]))
                        self.assertEqual(case["expect"][3], case["input"][3])

    def test_regeneration_leaves_other_work_alone(self):
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch).resolve()
            generate(root)
            sentinel = root / "another.package"
            sentinel.mkdir()
            (sentinel / "effect.toml").write_bytes(b"foreign")
            snapshot = {p: p.read_bytes() for p in root.glob("*/*")}
            generate(root)
            self.assertEqual(snapshot, {p: p.read_bytes() for p in root.glob("*/*")})
            unowned = root / effects[0].identifier / "effect.wgsl"
            unowned.write_bytes(b"foreign shader")
            with self.assertRaises(ValueError):
                generate(root)
            self.assertEqual(unowned.read_bytes(), b"foreign shader")

    def test_refuses_relative_paths_and_linked_output(self):
        with self.assertRaises(ValueError):
            generate(Path("relative"))
        with tempfile.TemporaryDirectory() as scratch:
            root = Path(scratch).resolve()
            folder = root / effects[0].identifier
            folder.mkdir()
            target = root / "saved.toml"
            target.write_bytes(b"original")
            (folder / "effect.toml").hardlink_to(target)
            with self.assertRaises(ValueError):
                generate(root)
            self.assertEqual(target.read_bytes(), b"original")


if __name__ == "__main__":
    unittest.main()
