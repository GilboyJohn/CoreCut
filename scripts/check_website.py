#!/usr/bin/env python3
"""Check local site references and platform downloads without a network connection."""

import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "website"
RELEASES = "https://github.com/GilboyJohn/CoreCut/releases"


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.refs = set()
        self.downloads = {}
        self.release_links = {}
        self.labels = {}
        self.field = None
        self.row = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.add(attrs["id"])
        if tag == "li":
            self.row = attrs.get("id")
        if tag == "a" and "button" in attrs.get("class", "").split() and self.row:
            self.downloads[self.row] = attrs.get("href")
        if tag == "a" and "data-release" in attrs:
            self.release_links.setdefault(attrs["data-release"], []).append(attrs.get("href"))
        if tag == "span":
            self.field = attrs.get("data-version") or attrs.get("id")
        for key in ("src", "href"):
            if key in attrs:
                self.refs.add(attrs[key])

    def handle_data(self, data):
        if self.field:
            self.labels.setdefault(self.field, []).append(data)

    def handle_endtag(self, tag):
        if tag == "li":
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
    mobile = f"{RELEASES}/download/touch-v{touch}/CoreCut-Touch-{touch}"
    expected = {
        "windows": f"{desktop}-Setup.exe",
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
        "setup": [expected["windows"]],
        "portable": [f"{desktop}-Portable.zip"],
        "windowsChecksums": [f"{RELEASES}/download/v{windows}/SHA256SUMS.txt"] * 2,
        "windowsNotes": [f"{RELEASES}/tag/v{windows}"],
        "web": [expected["macos"], expected["linux"]],
        "apk": [expected["android"]],
        "touchChecksums": [f"{RELEASES}/download/touch-v{touch}/SHA256SUMS.txt"],
        "touchNotes": [f"{RELEASES}/tag/touch-v{touch}"],
    }.items():
        if page.release_links.get(key) != links:
            raise SystemExit(f"Check static release links for {key}")
    for key, values in {
        "windows": [windows, windows],
        "touch": [touch, touch],
        "setup-name": [expected["windows"].rsplit("/", 1)[-1]],
    }.items():
        if page.labels.get(key) != values:
            raise SystemExit(f"Check static release labels for {key}")
    if not any(url.partition("?")[0] == "downloads.js" for url in page.refs):
        raise SystemExit("Missing automatic download updates")
    for ref in page.refs:
        if ref.startswith("https://"):
            continue
        if ref.startswith("#"):
            if ref[1:] not in page.ids:
                raise SystemExit(f"Broken website anchor {ref}")
            continue
        # Browser cache revisions on local CSS and JS are outside the filename.
        ref = ref.partition("?")[0]
        if not (SITE / ref).resolve().is_relative_to(SITE) or not (SITE / ref).is_file():
            raise SystemExit(f"Broken website reference {ref}")
    print(f"Website links OK for Windows {windows} and Touch {touch} (4 platforms)")


if __name__ == "__main__":
    main()
