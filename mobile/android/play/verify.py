# SPDX-License-Identifier: AGPL-3.0-or-later
"""Inspect Play release outputs. No install, signing or Play connection."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import subprocess
import zipfile
from xml.etree import ElementTree

PACKAGE = "io.github.gilboyjohn.corecut.touch"
EXCLUDED = (
    "REQUEST_INSTALL_PACKAGES", "UPDATE_PACKAGES_WITHOUT_USER_ACTION",
    "RECEIVE_BOOT_COMPLETED", "CONFIRM_INSTALL", "MANAGE_UNKNOWN_APP_SOURCES",
    "UpdateFeed", "UpdateInstaller", "InstallResult", "UpdateJob",
    "CoreCut/releases", "mobile-update.json", "beta-update.json", "-Android.apk",
)


def check(value, message):
    if not value:
        raise SystemExit(message)


def clean(blob, path):
    for item in EXCLUDED:
        check(item.encode("ascii") not in blob, f"Direct update reference {item} in {path}")


def inspect(package, bundle, expected):
    prefix = "base/" if bundle else ""
    assets = prefix + "assets/"
    with zipfile.ZipFile(package) as archive:
        names = archive.namelist()
        check(len(names) == len(set(names)), "Duplicate archive path.")
        public = {n.removeprefix(assets) for n in names if n.startswith(assets) and not n.endswith("/")}
        check(public == set(expected), "Unexpected packaged assets.")
        for name, digest in expected.items():
            with archive.open(assets + name) as src:
                check(hashlib.file_digest(src, "sha256").digest() == digest, f"Asset changed: {name}")
        dex = b"".join(archive.read(n) for n in names if re.fullmatch(r"(base/dex/)?classes\d*\.dex", n))
        clean(dex, package.name)
        for symbol in ("Lcom/google/android/play/core/appupdate/AppUpdateManager;",
                       "Lio/github/gilboyjohn/corecut/touch/MobileUpdates;", "startUpdateFlow", "completeUpdate"):
            check(symbol.encode("ascii") in dex, f"Missing {symbol}")
        if bundle:
            manifest = archive.read("base/manifest/AndroidManifest.xml")
            clean(manifest, "bundle manifest")
            check(PACKAGE.encode() in manifest and b"PlayCoreDialogWrapperActivity" in manifest,
                  "Missing Play integration in bundle manifest.")
    with package.open("rb") as src:
        print(f"{package.name}  {len(expected)} exact assets  {hashlib.file_digest(src, 'sha256').hexdigest()}")


def verify(root, sdk):
    expected = {}
    for asset in (root / "src/main/assets").iterdir():
        if asset.suffix in (".html", ".js", ".webmanifest"):
            clean(asset.read_bytes(), asset.name)
        with asset.open("rb") as src:
            expected[asset.name] = hashlib.file_digest(src, "sha256").digest()
    check("app-updates.js" in expected and "sw.js" not in expected, "Unexpected updater assets.")
    output = root / "build/outputs"
    apk, = (output / "apk/release").glob("*-unsigned.apk")
    aab, = (output / "bundle/release").glob("*.aab")
    aapt = sdk / "build-tools/34.0.0" / ("aapt.exe" if os.name == "nt" else "aapt")
    manifest = ElementTree.parse(Path(__file__).resolve().parents[1] / "AndroidManifest.xml").getroot()
    ns = "{http://schemas.android.com/apk/res/android}"
    code, version = manifest.get(ns + "versionCode"), manifest.get(ns + "versionName")
    badge = subprocess.check_output([aapt, "dump", "badging", apk]).decode("utf-8")
    check(badge.startswith(f"package: name='{PACKAGE}' versionCode='{code}' versionName='{version}'")
          and "sdkVersion:'29'" in badge and "targetSdkVersion:'36'" in badge, "Unexpected APK identity.")
    tree = subprocess.check_output([aapt, "dump", "xmltree", apk, "AndroidManifest.xml"])
    clean(tree, "APK manifest")
    check(b"PlayCoreDialogWrapperActivity" in tree and b"uses-permission" not in tree
          and b"E: service " not in tree and b"E: receiver " not in tree,
          "Review new Play components or permissions.")
    print(f"{PACKAGE} {version} ({code}), target 36. No APK permissions, services or receivers.")
    inspect(apk, False, expected)
    inspect(aab, True, expected)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", required=True, type=Path)
    parser.add_argument("--sdk", required=True, type=Path)
    cfg = parser.parse_args()
    verify(cfg.project.resolve(), cfg.sdk.resolve())
