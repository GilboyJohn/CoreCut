#!/usr/bin/env python3
"""Check local site references and platform downloads without a network connection."""

import re
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "website"
REPO = "https://github.com/GilboyJohn/CoreCut"
RELEASES = REPO + "/releases"


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.refs = set()
        self.demos = set()
        self.launches = 0
        self.downloads = {}
        self.release_links = {}
        self.labels = {}
        self.field = None
        self.row = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            if attrs["id"] in self.ids:
                raise SystemExit(f"Repeated homepage ID {attrs['id']}")
            self.ids.add(attrs["id"])
        if tag == "article":
            self.row = attrs.get("id")
        if tag == "a" and self.row:
            if self.row == "browser" and attrs.get("data-release") == "web":
                self.downloads[attrs.get("id")] = attrs.get("href")
            elif "btn" in attrs.get("class", "").split():
                self.downloads[self.row] = attrs.get("href")
        if tag == "a" and "data-release" in attrs:
            self.release_links.setdefault(attrs["data-release"], []).append(attrs.get("href"))
        if tag == "span":
            self.field = attrs.get("data-version") or attrs.get("id")
        if tag == "a" and attrs.get("href") == "touch/":
            self.launches += 1
        if tag == "img" and "data-gif" in attrs:
            self.demos.add(attrs["data-gif"])
        for key in ("src", "href", "data-gif"):
            if key in attrs:
                self.refs.add(attrs[key])

    def handle_data(self, data):
        if self.field:
            self.labels.setdefault(self.field, []).append(data)

    def handle_endtag(self, tag):
        if tag == "article":
            self.row = None
        if tag == "span":
            self.field = None


def main():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")

    def version(prefix):
        pattern = re.escape(f"{RELEASES}/tag/{prefix}v") + r"(\d+\.\d+\.\d+)\b"
        versions = set(re.findall(pattern, readme))
        if len(versions) != 1:
            raise SystemExit(f"Expected one {prefix or 'Windows '}release version in README.md")
        return versions.pop()

    windows, touch = version(""), version("touch-")
    desktop = f"{RELEASES}/download/v{windows}/CoreCut-{windows}-Windows-x64"
    brand = "Touch" if tuple(map(int, touch.split("."))) < (0, 1, 6) else "Mobile"
    mobile = f"{RELEASES}/download/touch-v{touch}/CoreCut-{brand}-{touch}"
    expected = {
        "windows": "https://apps.microsoft.com/detail/9npntb7nlzzc",
        "macos": f"{mobile}-Web.zip",
        "linux": f"{mobile}-Web.zip",
        "android": f"{mobile}-Android.apk",
    }
    page = Page()
    page.feed((SITE / "index.html").read_text(encoding="utf-8"))
    for platform, href in expected.items():
        if page.downloads.get(platform) != href:
            raise SystemExit(f"Check {platform} download. Expected {href}")
    # JavaScript is optional. Every download, note, and checksum must already
    # reference a complete, consistent release in the original HTML.
    for key, links in {
        "setup": [f"{desktop}-Setup.exe"],
        "portable": [f"{desktop}-Portable.zip"],
        "windowsChecksums": [f"{RELEASES}/download/v{windows}/SHA256SUMS.txt"] * 2,
        "windowsNotes": [f"{RELEASES}/tag/v{windows}"],
        "web": [expected["macos"], expected["linux"]],
        "apk": [expected["android"]],
        "touchChecksums": [f"{RELEASES}/download/touch-v{touch}/SHA256SUMS.txt"],
        "touchNotes": [f"{RELEASES}/tag/touch-v{touch}"],
        "touchGuide": [f"{REPO}/blob/touch-v{touch}/mobile/README.md"],
        "serverGuide": [f"{REPO}/blob/touch-v{touch}/mobile/README.md#run-locally"],
        "desktopGuide": [f"{REPO}/blob/v{windows}/README.md#first-edit"],
        "sharingGuide": [f"{REPO}/blob/v{windows}/src/crates/corecut-sync/README.md"],
        "credits": [f"{REPO}/blob/v{windows}/README.md#license"],
    }.items():
        if page.release_links.get(key) != links:
            raise SystemExit(f"Check static release links for {key}")
    for key, values in {
        "windows": [windows, windows],
        "touch": [touch, touch],
        "setup-name": [f"CoreCut-{windows}-Windows-x64-Setup.exe"],
    }.items():
        if page.labels.get(key) != values:
            raise SystemExit(f"Check static release labels for {key}")
    # The source ZIP matches the editor hosted here, independent of APK releases.
    hosted_source = "touch-source-0.1.17.zip"
    required = {"home.css", "loading.css", "loading.js", "motion.js", "player.js", "tour.js", "looks.js", "downloads.js", hosted_source,
                "assets/LICENSE-HankenGrotesk.txt", "assets/LICENSE-InstrumentSerif.txt"}
    anchors = {"downloads", "editor", "looks", "touch", "help", "demo-editor", "reduce-motion", "seek"}
    if required - page.refs or page.launches < 4 or anchors - page.ids:
        raise SystemExit("Check the tour, preview, local editor links and automatic downloads")
    for name in re.findall(r"url\(([^)]+)\)", (SITE / "home.css").read_text(encoding="utf-8")):
        page.refs.add(name.strip("'\""))
    demos = {"assets/" + name + ".gif" for name in
             ("editor", "home", "sharing", "touch-home", "touch-editor", "touch-landscape")}
    if page.demos != demos:
        raise SystemExit("Check the six homepage demos")
    for ref in page.refs:
        if ref.startswith("https://") or ref in ("touch/", hosted_source):
            continue
        if ref.startswith("#"):
            if ref[1:] not in page.ids:
                raise SystemExit(f"Broken website anchor {ref}")
            continue
        # Browser cache revisions on local CSS and JS are outside the filename.
        ref = ref.partition("?")[0]
        target = SITE / ref / "index.html" if ref.endswith("/") else SITE / ref
        if not target.resolve().is_relative_to(SITE) or not target.is_file():
            raise SystemExit(f"Broken website reference {ref}")
        if ref in demos and not target.read_bytes().startswith(b"GIF89a"):
            raise SystemExit(f"Expected GIF demo at {ref}")
    subprocess.run([sys.executable, "-I", "-B", str(ROOT / "scripts/check_resources.py")], check=True)
    print(f"Website links OK for Windows {windows} and CoreCut Mobile {touch} (4 platforms)")


if __name__ == "__main__":
    main()
