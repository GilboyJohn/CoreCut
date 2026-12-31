# SPDX-License-Identifier: AGPL-3.0-or-later
"""Exercise the actual SDK/JDK release path with disposable keys and resource-only APKs."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
PIN = "1e897b4cc0ccc567381dee446bc8b9eda2bb4f57dfb89ad2dfba59e022399e03"
EXE = ".exe" if os.name == "nt" else ""
NAME = "CoreCut-Mobile-0.1.20-Android.apk"
MANIFEST = """<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="io.github.gilboyjohn.corecut.touch" android:versionCode="21" android:versionName="0.1.20">
    <uses-sdk android:minSdkVersion="29" android:targetSdkVersion="36"/>
    <application android:hasCode="false"/>
</manifest>"""


class FeedTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        work = tempfile.TemporaryDirectory(prefix="corecut-update-test-")
        cls.addClassCleanup(work.cleanup)
        cls.root = Path(work.name)
        cls.env = dict(os.environ)
        for name in ("CORECUT_STORE_PASS", "JAVA_TOOL_OPTIONS", "JDK_JAVA_OPTIONS", "_JAVA_OPTIONS", "CLASSPATH"):
            cls.env.pop(name, None)
        cls.sign_env = dict(cls.env, CORECUT_STORE_PASS=secrets.token_hex(24))
        cls.tools = options.sdk / "build-tools" / "36.0.0"
        cls.bin = options.jdk / "bin"
        cls.jars = sorted((options.sdk / "platforms").glob("android-*/android.jar"))
        if not cls.jars:
            raise RuntimeError("Install an Android SDK platform for the synthetic APK.")
        cls.android = cls.root / "source/mobile/android"
        cls.release = cls.android / "release"
        cls.release.mkdir(parents=True)
        (cls.android / "AndroidManifest.xml").write_text(MANIFEST, encoding="utf-8")
        shutil.copyfile(HERE / "feed.py", cls.release / "feed.py")
        cls.source = (HERE / "MobileUpdate.java").read_text(encoding="utf-8")
        assert cls.source.count(PIN) == 1
        cls.rsa, cls.rsa_pin = cls.generate("RSA")
        cls.ec, cls.ec_pin = cls.generate("EC")
        cls.good = cls.fixture("good", MANIFEST, cls.rsa)
        cls.other = cls.fixture("other", MANIFEST, cls.ec)
        cls.wrong_package = cls.fixture("package", MANIFEST.replace(".touch", ".fixture"), cls.rsa)
        cls.wrong_code = cls.fixture("code", MANIFEST.replace('"21"', '"22"'), cls.rsa)

    @classmethod
    def generate(cls, algorithm):
        key = cls.root / (algorithm + ".p12")
        args = ["-keystore", key, "-storetype", "PKCS12", "-alias", "touch",
                "-storepass:env", "CORECUT_STORE_PASS"]
        keytool = cls.bin / ("keytool" + EXE)
        subprocess.run([keytool, "-genkeypair", "-keyalg", algorithm, "-dname",
                        "CN=Disposable Fixture", "-validity", "2", *args],
                       env=cls.sign_env, check=True, capture_output=True)
        cert = subprocess.check_output([keytool, "-exportcert", *args], env=cls.sign_env)
        return key, hashlib.sha256(cert).hexdigest()

    @classmethod
    def fixture(cls, folder, manifest, key):
        out = cls.root / folder
        out.mkdir()
        src = out / "AndroidManifest.xml"
        src.write_text(manifest, encoding="utf-8")
        unsigned = out / "unsigned.apk"
        subprocess.run([cls.tools / ("aapt2" + EXE), "link", "-I", cls.jars[-1],
                        "--manifest", src, "-o", unsigned], env=cls.env, check=True)
        apk = out / NAME
        subprocess.run([cls.bin / ("java" + EXE), "-cp", cls.tools / "lib/apksigner.jar",
                        "com.android.apksigner.ApkSignerTool", "sign", "--ks", key,
                        "--ks-key-alias", "touch", "--ks-pass", "env:CORECUT_STORE_PASS",
                        "--out", apk, unsigned], env=cls.sign_env, check=True)
        return apk

    def setUp(self):
        # Only the disposable source copy trusts a test key. The shipped
        # command deliberately has no flag or environment override for its pin.
        self.pin(self.rsa_pin)
        temp = tempfile.TemporaryDirectory(dir=self.root)
        self.addCleanup(temp.cleanup)
        self.apk = Path(temp.name) / NAME
        shutil.copyfile(self.good, self.apk)
        self.preview = self.apk.with_name("mobile-update.json")

    def pin(self, value):
        (self.release / "MobileUpdate.java").write_text(self.source.replace(PIN, value), encoding="utf-8")

    def command(self, action, *args, ok=True, env=None, apk=None):
        proc = subprocess.run([sys.executable, "-I", "-B", self.release / "feed.py", action,
                               "--sdk", options.sdk, "--jdk", options.jdk, "--apk", apk or self.apk, *args],
                              env=env or self.env, capture_output=True, timeout=200)
        self.assertNotIn(self.sign_env["CORECUT_STORE_PASS"].encode(), proc.stdout + proc.stderr)
        self.assertEqual(proc.returncode == 0, ok, proc.stderr.decode(errors="replace"))
        if ok:
            self.assertIn(b"Verified ", proc.stdout)
        else:
            self.assertIn(b"Update rejected.", proc.stderr)

    def sign(self, notes="New editor", *, key=None, **kwargs):
        self.command("sign", "--key", key or self.rsa, "--notes", notes, env=self.sign_env, **kwargs)

    def test_preview_round_trip_and_exact_payload(self):
        notes = 'Keep "drafts" \\ projects\nCafé 🎬'
        self.sign(notes)
        self.command("verify")
        envelope = self.preview.read_bytes()
        self.assertTrue(envelope.isascii() and len(envelope) <= 16_384)
        data = json.loads(envelope)
        self.assertEqual(list(data), ["payload", "signature"])
        body = json.loads(base64.b64decode(data["payload"], validate=True))
        self.assertEqual(body, dict(schema=1, package="io.github.gilboyjohn.corecut.touch",
                                    version="0.1.20", code=21, size=self.apk.stat().st_size,
                                    sha256=hashlib.sha256(self.apk.read_bytes()).hexdigest(),
                                    channel="preview", notes=notes))
        self.sign("Do not overwrite", ok=False)
        self.assertEqual(self.preview.read_bytes(), envelope)

    def test_beta_ec_boundary(self):
        self.pin(self.ec_pin)
        shutil.copyfile(self.other, self.apk)
        self.command("sign", "--key", self.ec, "--notes", "🎬" * 400, "--channel", "beta", env=self.sign_env)
        self.command("verify", "--channel", "beta")
        self.assertFalse(self.preview.exists())
        self.apk.with_name("beta-update.json").rename(self.preview)
        self.command("verify", ok=False)

    def test_unsigned_other_signer_wrong_package_wrong_code_and_modified_apk(self):
        for apk in (self.good.with_name("unsigned.apk"), self.other, self.wrong_package, self.wrong_code):
            with self.subTest(apk=apk.parent.name):
                shutil.copyfile(apk, self.apk)
                self.sign(ok=False)
                self.assertFalse(self.preview.exists())
        shutil.copyfile(self.good, self.apk)
        self.sign()
        altered = bytearray(self.apk.read_bytes())
        altered[45] ^= 1
        self.apk.write_bytes(altered)
        self.command("verify", ok=False)

    def test_production_pin_rejects_synthetic_key_and_wrong_local_key(self):
        self.pin(PIN)
        self.sign(ok=False)
        self.pin(self.rsa_pin)
        self.sign(key=self.ec, ok=False)
        self.command("sign", "--key", self.rsa, "--notes", "Ready", ok=False)
        self.assertFalse(self.preview.exists())

    def test_bad_notes_and_renamed_artifact(self):
        for notes in ("🎬" * 400 + "x", "A\rb", "Bad\u202etext", "https://example.org/"):
            self.sign(notes, ok=False)
        self.apk = self.apk.rename(self.apk.with_name("CoreCut-Mobile-0.01.20-Android.apk"))
        self.sign(ok=False)
        self.assertFalse(self.preview.exists())

    def test_changed_notes_digest_signature_and_envelope(self):
        self.sign()
        data = json.loads(self.preview.read_bytes())
        body = json.loads(base64.b64decode(data["payload"]))
        for key, value in (("notes", "Changed"), ("sha256", "0" * 64), ("url", "invalid")):
            changed = json.dumps(dict(body, **{key: value}), separators=(",", ":")).encode()
            forged = dict(data, payload=base64.b64encode(changed).decode())
            self.preview.write_text(json.dumps(forged, separators=(",", ":")), encoding="ascii")
            self.command("verify", ok=False)
        for raw in (b"{" + b" " * 16_384, b'{"payload":"?"}',
                    json.dumps(dict(data, signature="AAAA")).encode(),
                    b'{"payload":"irrelevant",' + json.dumps(data).encode()[1:]):
            self.preview.write_bytes(raw)
            self.command("verify", ok=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sdk", type=Path, required=True)
    parser.add_argument("--jdk", type=Path, required=True)
    options, args = parser.parse_known_args()
    options.sdk, options.jdk = options.sdk.resolve(), options.jdk.resolve()
    unittest.main(argv=[sys.argv[0], *args])
