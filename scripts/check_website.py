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
        self.row = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if "id" in attrs:
            self.ids.add(attrs["id"])
        if tag == "li":
            self.row = attrs.get("id")
        if tag == "a" and "button" in attrs.get("class", "").split() and self.row:
            self.downloads[self.row] = attrs.get("href")
        for key in ("src", "href"):
            if key in attrs:
                self.refs.add(attrs[key])

    def handle_endtag(self, tag):
        if tag == "li":
            self.row = None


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
    for href in (
        f"{desktop}-Portable.zip",
        f"{RELEASES}/download/v{windows}/SHA256SUMS.txt",
        f"{RELEASES}/download/touch-v{touch}/SHA256SUMS.txt",
    ):
        if href not in page.refs:
            raise SystemExit(f"Missing link to {href}")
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
