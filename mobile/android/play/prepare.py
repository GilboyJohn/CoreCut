# SPDX-License-Identifier: AGPL-3.0-or-later
"""Prepare a clean standalone Gradle project for the Google Play channel."""
import argparse
import re
import shutil
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
ANDROID = HERE.parent
MOBILE = ANDROID.parent
PACKAGE = "io.github.gilboyjohn.corecut.touch"
PLAY = "https://play.google.com/store/apps/details?id=" + PACKAGE


def replace(text, original, replacement):
    if text.count(original) != 1:
        raise SystemExit("Shared editor changed. Review Play staging before packaging.")
    return text.replace(original, replacement)


def play_profile(text):
    text = replace(text, "https://github.com/GilboyJohn/CoreCut/releases?q=touch-v", PLAY)
    text = replace(text, "(android?'Android':'Web')+' preview'", "'Google Play'")
    anchor = "    note('The error log stays here"
    return replace(text, anchor, "    note('Google Play checks for updates and manages downloads. "
                   "Your projects stay on this device.'),\n" + anchor)


def play_home(text):
    for start, end in (('<aside id="updateOffer"', '</aside>'),
                       ('<section id="updatePreferences"', '</section>')):
        first = text.index(start)
        last = text.index(end, first) + len(end)
        text = text[:first] + text[last:]
    return replace(text, '<h1 id="appUpdatesTitle">Updates</h1>',
                   '<h1 id="appUpdatesTitle">Google Play updates</h1>')


def stage(out):
    if out.exists() or out.is_relative_to(MOBILE.parent):
        raise SystemExit("Use a new output folder outside the repository.")
    manifest = ElementTree.parse(ANDROID / "AndroidManifest.xml").getroot()
    ns = "{http://schemas.android.com/apk/res/android}"
    version = manifest.get(ns + "versionName", "")
    code = manifest.get(ns + "versionCode", "")
    if (manifest.get("package") != PACKAGE or not re.fullmatch(r"\d{1,3}\.\d{1,3}\.\d{1,3}", version)
            or not re.fullmatch(r"[1-9][0-9]{0,9}", code) or int(code) > 2_100_000_000):
        raise SystemExit("Review the source package and version.")
    main = out / "src/main"
    java = main / "java"
    java.mkdir(parents=True)
    for name in ("settings.gradle", "gradle.properties"):
        shutil.copyfile(HERE / name, out / name)
    build = (HERE / "build.gradle").read_text(encoding="utf-8")
    (out / "build.gradle").write_text(build.replace("@VERSION@", version).replace("@CODE@", code),
                                       encoding="utf-8")
    shutil.copyfile(HERE / "AndroidManifest.xml", main / "AndroidManifest.xml")
    # Copy only the two shared classes and an explicitly filtered link handler.
    # No direct updater, feed, background job or installer enters this source set.
    editor = (ANDROID / "Editor.java").read_text(encoding="utf-8")
    editor = replace(editor, "Open the CoreCut repository on GitHub in a browser.",
                     "Could not open the link. Check Google Play or your browser.")
    (java / "Editor.java").write_text(editor, encoding="utf-8")
    shutil.copyfile(ANDROID / "SaveChunks.java", java / "SaveChunks.java")
    shutil.copyfile(HERE / "MobileUpdates.java", java / "MobileUpdates.java")
    links = (ANDROID / "GitHubLinks.java").read_text(encoding="utf-8")
    links = replace(links, 'REPO+"/releases?q=touch-v"', '"' + PLAY + '"')
    (java / "GitHubLinks.java").write_text(links, encoding="utf-8")
    shutil.copytree(ANDROID / "res", main / "res")
    shutil.copyfile(MOBILE / "www/small.png", main / "res/drawable/icon.png")
    assets = main / "assets"
    assets.mkdir()
    allowed = re.compile(re.search(r'ASSET_NAME=Pattern.compile\("([^"\\]+)"\)', editor)[1])
    for src in (MOBILE / "www").iterdir():
        if not src.is_file() or src.is_symlink() or not allowed.fullmatch(src.name):
            raise SystemExit("Unexpected asset in editor.")
        target = assets / src.name
        if src.name == "sw.js":
            continue
        if src.name == "updates.js":
            target.write_text("export function watchUpdates(){return null}\n", encoding="utf-8")
        elif src.name == "app-updates.js":
            shutil.copyfile(HERE / "app-updates.js", target)
        elif src.name in ("index.html", "profile.js"):
            transform = play_home if src.name == "index.html" else play_profile
            target.write_text(transform(src.read_text(encoding="utf-8")), encoding="utf-8")
        else:
            shutil.copyfile(src, target)
    print(f"Prepared CoreCut Mobile {version} ({code}) for Google Play.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    stage(parser.parse_args().out.resolve())
