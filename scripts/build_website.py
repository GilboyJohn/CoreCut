#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Build the static site only. The hosted CoreCut Mobile app and source ship separately."""
import argparse
from hashlib import sha256
from pathlib import Path
import re
import subprocess
import sys
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "website"
SHELL = ("style.css", "home.css", "loading.css", "loading.js", "motion.js", "player.js", "tour.js", "looks.js", "downloads.js", "blog.css")
ASSETS = (
    "corecut-symbol.svg", "corecut_logo_256.png", "HankenGrotesk-Bold.ttf",
    "HankenGrotesk-Regular.ttf", "LICENSE-HankenGrotesk.txt", "home.jpg",
    "editor.jpg", "sharing.png", "touch-home.png", "touch-editor.png",
    "touch-landscape.png", "home.gif", "editor.gif", "sharing.gif",
    "touch-home.gif", "touch-editor.gif", "touch-landscape.gif",
    "windows-editor.png", "windows-home.png", "scenes.webp", "stories.jpg",
    "yosemite.mp4", "filmstrip.webp",
    *(f"feature-{n}.{ext}" for n in range(9) for ext in ("jpg", "mp4")),
    "InstrumentSerif-Italic.ttf", "LICENSE-InstrumentSerif.txt",
)


def read(name):
    path = SITE / name
    if path.is_symlink() or not path.resolve().is_relative_to(SITE):
        raise ValueError(f"Unexpected file {name}")
    data = path.read_bytes()
    if path.suffix in {".html", ".xml", ".txt", ".css", ".js", ".svg"}:
        data = data.replace(b"\r\n", b"\n")
    return data


def build(out):
    if out.exists() or out.is_relative_to(ROOT):
        raise SystemExit("Choose a new directory outside the repository.")
    subprocess.run([sys.executable, "-I", "-B", ROOT / "scripts/check_website.py"], check=True)
    # Use the checked sitemap and named assets only. Never recursively copy
    # hosting files, development helpers or the independent CoreCut Mobile deployment.
    pages = []
    for loc in ElementTree.fromstring(read("sitemap.xml")).iterfind(".//{*}loc"):
        match = re.fullmatch(r"https://corecut\.org/((?:[a-z0-9-]+/)*)", loc.text)
        if not match or match[1].startswith("touch/"):
            raise ValueError(f"Unexpected page {loc.text}")
        pages.append(match[1] + "index.html")
    # Include only cover pairs belonging to checked blog posts in the sitemap.
    covers = ["blog-index.jpg"]
    for page in pages:
        post = re.fullmatch(r"blog/([a-z0-9-]+)/index\.html", page)
        if post:
            covers.extend((f"blog-{post[1]}.jpg", f"blog-{post[1]}-small.jpg"))
    out.mkdir(parents=True)
    (out / "assets").mkdir()
    for name in ("robots.txt", "sitemap.xml", "resources.css", "tool-math.js", "tools.js",
                 *("assets/" + name for name in (*ASSETS, *covers))):
        (out / name).write_bytes(read(name))
    # Reuse cached homepage scripts when their contents have not changed.
    stamps = {}
    for name in SHELL:
        data = read(name)
        path = Path(name)
        stamped = f"{path.stem}.{sha256(data).hexdigest()[:12]}{path.suffix}"
        (out / stamped).write_bytes(data)
        stamps[name] = stamped
    for name in [*pages, "404.html"]:
        data = read(name)
        for src, dest in stamps.items():
            data = data.replace(f'{src}"'.encode(), f'{dest}"'.encode())
        target = out / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    print(f"Built {len(pages)} site pages at {out}, excluding CoreCut Mobile and its source archive")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    build(parser.parse_args().output.resolve())
