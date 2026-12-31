# SPDX-License-Identifier: AGPL-3.0-or-later
"""Build the offline Android client with the Android SDK and JDK 21."""
from pathlib import Path
import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

HERE = Path(__file__).resolve().parent
MOBILE = HERE.parent
args = argparse.ArgumentParser(description=__doc__)
args.add_argument("--sdk", required=True, type=Path)
args.add_argument("--out", required=True, type=Path)
args.add_argument("--key", type=Path, help="Private PKCS12 keystore with the touch alias")
args.add_argument("--jdk", required=True, type=Path)
cfg = args.parse_args()
dest = cfg.out.resolve()
if dest.exists() or dest.is_relative_to(MOBILE.parent):
    raise SystemExit("Choose a new file outside the source tree.")
tools = cfg.sdk.resolve() / "build-tools" / "36.0.0"
android = cfg.sdk.resolve() / "platforms" / "android-37.0" / "android.jar"
jdk = cfg.jdk.resolve() / "bin"
exe = ".exe" if os.name == "nt" else ""


def run(*cmd, signing=False):
    env = dict(os.environ)
    if not signing:
        env.pop("CORECUT_STORE_PASS", None)
    subprocess.run([str(c) for c in cmd], env=env, check=True)


def java(tool, *params, signing=False):
    run(jdk / ("java" + exe), "-Xmx384m", "-XX:ActiveProcessorCount=2",
        "-cp", tools / "lib" / (tool + ".jar"),
        "com.android.tools.r8.D8" if tool == "d8" else "com.android.apksigner.ApkSignerTool",
        *params, signing=signing)


# Read the WebView's actual allowlist so it cannot drift from the APK check.
source = (HERE / "Editor.java").read_text(encoding="utf-8")
patterns = re.findall(r'ASSET_NAME\s*=\s*Pattern\.compile\("([^"\\]+)"\)', source)
if len(patterns) != 1:
    raise SystemExit("Expected one portable Android asset pattern.")
allowed = re.compile(patterns[0])
expected = set()
for path in (MOBILE / "www").iterdir():
    if path.is_symlink() or not path.is_file() or not allowed.fullmatch(path.name):
        raise SystemExit(f"Android WebView cannot serve asset: {path.name!r}")
    expected.add("assets/" + path.name)

run(sys.executable, "-I", "-B", MOBILE / "version.py", "--check")
with tempfile.TemporaryDirectory(prefix="touch-") as work:
    tmp = Path(work)
    # Keep the PNG fallback in sync with the web manifest. Only the Android
    # launcher uses the adaptive resources and API 33 themed layer.
    res = tmp / "res"
    launcher = (
        "drawable/corecut_fg.xml",
        "drawable/corecut_mono.xml",
        "drawable-anydpi-v26/icon.xml",
        "drawable-anydpi-v33/icon.xml",
        "values/corecut_colors.xml",
    )
    for name in launcher:
        original = HERE / "res" / name
        if original.is_symlink() or not original.is_file():
            raise SystemExit(f"Invalid launcher resource: {name}")
        (res / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(original, res / name)
    shutil.copyfile(MOBILE / "www" / "small.png", res / "drawable" / "icon.png")
    apk = tmp / "unsigned.apk"
    aapt = tools / ("aapt2" + exe)
    run(aapt, "compile", "--dir", res, "-o", tmp / "res.zip")
    run(aapt, "link", "-I", android, "--manifest", HERE / "AndroidManifest.xml",
        "-A", MOBILE / "www", "-o", apk, tmp / "res.zip")
    classes = tmp / "classes"
    classes.mkdir()
    run(jdk / ("javac" + exe), "-J-Xmx256m", "-J-XX:ActiveProcessorCount=2",
        "-encoding", "UTF-8", "-g:none", "--release", "8", "-classpath",
        android, "-d", classes, HERE / "Editor.java", HERE / "GitHubLinks.java",
        HERE / "SaveChunks.java", HERE / "MobileUpdates.java", HERE / "UpdateFeed.java",
        HERE / "UpdateJob.java", HERE / "UpdateInstaller.java", HERE / "InstallResult.java")
    java("d8", "--release", "--lib", android, "--min-api", "29", "--output", tmp,
         *sorted(classes.rglob("*.class")))
    with zipfile.ZipFile(apk, "a") as z:
        z.write(tmp / "classes.dex", "classes.dex")
    aligned = tmp / "aligned.apk"
    run(tools / ("zipalign" + exe), "-f", "4", apk, aligned)
    if cfg.key:
        signed = tmp / "signed.apk"
        java("apksigner", "sign", "--ks", cfg.key.resolve(), "--ks-key-alias", "touch",
             "--ks-pass", "env:CORECUT_STORE_PASS", "--out", signed, aligned, signing=True)
        java("apksigner", "verify", "--verbose", signed)
        aligned = signed
    with zipfile.ZipFile(aligned) as check:
        drawables = {"res/" + name for name in launcher if name.startswith("drawable")}
        drawables.add("res/drawable/icon.png")
        if not drawables.issubset(check.namelist()):
            raise SystemExit("Missing Android launcher resource.")
        if expected != {n for n in check.namelist() if n.startswith("assets/")}:
            raise SystemExit("Invalid asset list.")
        # Verify every byte without holding two copies of the speech model.
        for name in expected:
            with check.open(name) as packed, (MOBILE / "www" / Path(name).name).open("rb") as original:
                while True:
                    block = original.read(256 * 1024)
                    if block != packed.read(256 * 1024):
                        raise SystemExit("Asset mismatch.")
                    if not block:
                        break
    with aligned.open("rb") as src, dest.open("xb") as out:
        shutil.copyfileobj(src, out)
    print(f"Verified {len(expected)} application assets in {dest.name}")
