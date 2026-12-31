# SPDX-License-Identifier: AGPL-3.0-or-later
"""Sign or independently verify a CoreCut direct Android update beside its APK."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
PACKAGE = "io.github.gilboyjohn.corecut.touch"
CHANNELS = {"preview": "mobile-update.json", "beta": "beta-update.json"}
MAX_FEED = 16_384
MAX_APK = 512 * 1024 * 1024
EXE = ".exe" if os.name == "nt" else ""


def require(ok, message):
    if not ok:
        raise ValueError(message)


def compact(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def source_version():
    manifest = ET.parse(HERE.parent / "AndroidManifest.xml").getroot()
    attr = "{http://schemas.android.com/apk/res/android}"
    version = manifest.get(attr + "versionName", "")
    code = manifest.get(attr + "versionCode", "")
    require(manifest.get("package") == PACKAGE and
            re.fullmatch(r"(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){2}", version)
            and re.fullmatch(r"[1-9][0-9]{0,9}", code) and 21 <= int(code) <= 2_100_000_000,
            "Invalid package or version in AndroidManifest.xml.")
    return version, int(code)


def unpack(raw):
    require(0 < len(raw) <= MAX_FEED and raw.isascii(), "Invalid envelope size or encoding.")
    envelope = json.loads(raw)
    payload = base64.b64decode(envelope["payload"], validate=True)
    notes = json.loads(payload.decode("utf-8"))["notes"]
    signature = envelope["signature"]
    require(isinstance(notes, str) and isinstance(signature, str)
            and 0 < len(base64.b64decode(signature, validate=True)) <= 1024,
            "Invalid notes or signature.")
    return notes, signature


def snapshot(apk, target):
    # aapt, apksigner and the hasher must operate on the same private copy.
    digest = hashlib.sha256()
    with apk.open("rb") as src, target.open("xb") as dest:
        while block := src.read(256 * 1024):
            require(dest.tell() + len(block) <= MAX_APK, "APK exceeds 512 MiB.")
            digest.update(block)
            dest.write(block)
    return target.stat().st_size, digest.hexdigest()


def process(cfg):
    version, code = source_version()
    apk = cfg.apk.resolve(strict=True)
    require(apk.name == f"CoreCut-Mobile-{version}-Android.apk" and apk.is_file()
            and 0 < apk.stat().st_size <= MAX_APK, "Check the APK filename, version and size.")
    feed = apk.with_name(CHANNELS[cfg.channel])
    signing = cfg.action == "sign"
    env = dict(os.environ)
    for name in ("JAVA_TOOL_OPTIONS", "JDK_JAVA_OPTIONS", "_JAVA_OPTIONS", "CLASSPATH"):
        env.pop(name, None)
    if signing:
        key = cfg.key.resolve(strict=True)
        require(key.is_file() and not key.is_relative_to(ROOT) and not feed.is_relative_to(ROOT),
                "Keep the signing key and release outputs outside this repository.")
        require(not feed.exists() and not feed.is_symlink(), "Choose a new output directory.")
        require(env.get("CORECUT_STORE_PASS"), "Missing local signing password.")
        notes, argument = cfg.notes, str(key)
    else:
        env.pop("CORECUT_STORE_PASS", None)
        require(feed.is_file() and not feed.is_symlink(), "Missing update envelope.")
        with feed.open("rb") as src:
            original = src.read(MAX_FEED + 1)
        notes, argument = unpack(original)
    require(len(notes.encode("utf-16-le")) <= 1600, "Notes exceed 800 UTF-16 units.")
    tools = cfg.sdk.resolve() / "build-tools" / "36.0.0"
    java = cfg.jdk.resolve() / "bin" / ("java" + EXE)
    with tempfile.TemporaryDirectory(prefix="corecut-feed-") as work:
        copy = Path(work) / apk.name
        size, digest = snapshot(apk, copy)
        result = subprocess.run([
            java, "-Xmx384m", "-XX:ActiveProcessorCount=2", "-cp", tools / "lib/apksigner.jar",
            HERE / "MobileUpdate.java", cfg.action, copy, tools / ("aapt" + EXE),
            version, str(code), cfg.channel, argument,
        ], input=notes.encode("utf-8"), stdout=subprocess.PIPE, cwd=work, env=env, timeout=180)
        require(result.returncode == 0, "Could not verify the APK and update signature.")

    # Reconstruct every field independently. Exact bytes also reject duplicate
    # JSON keys, noncanonical Base64 and unsigned fields in the outer object.
    raw = result.stdout
    _, signature = unpack(raw)
    payload = compact(dict(schema=1, package=PACKAGE, version=version, code=code, size=size,
                           sha256=digest, channel=cfg.channel, notes=notes))
    expected = compact(dict(payload=base64.b64encode(payload).decode("ascii"), signature=signature))
    require(raw == expected and (signing or raw == original), "Update envelope does not match the APK.")
    with apk.open("rb") as src:
        require(hashlib.file_digest(src, "sha256").hexdigest() == digest, "APK changed during verification.")
    if signing:
        with feed.open("xb") as output:
            output.write(raw)
    print(f"Verified {feed.name} for touch-v{version} (code {code}, {size} bytes), SHA-256 {digest}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    for action in ("sign", "verify"):
        sub = actions.add_parser(action)
        sub.add_argument("--sdk", required=True, type=Path)
        sub.add_argument("--jdk", required=True, type=Path)
        sub.add_argument("--apk", required=True, type=Path)
        sub.add_argument("--channel", choices=CHANNELS, default="preview")
        if action == "sign":
            sub.add_argument("--key", required=True, type=Path)
            sub.add_argument("--notes", required=True)
    try:
        process(parser.parse_args())
    except ValueError as error:
        parser.exit(1, f"Update rejected. {error}\n")
    except (KeyError, TypeError, OSError, RecursionError, subprocess.TimeoutExpired, ET.ParseError):
        parser.exit(1, "Update rejected. Check the input files, SDK, JDK and envelope.\n")


if __name__ == "__main__":
    main()
