# SPDX-License-Identifier: AGPL-3.0-or-later
"""On-demand Windows portable updater. Fetch only official stable CoreCut assets."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import subprocess
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen
import zipfile

REPO = "GilboyJohn/CoreCut"
API = f"https://api.github.com/repos/{REPO}/releases/latest"
LIMIT = 1024 ** 3


def version(tag):
    if not isinstance(tag, str) or not re.fullmatch(r"v(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}", tag, re.ASCII):
        raise ValueError("Expected a stable CoreCut version")
    return tuple(map(int, tag[1:].split(".")))


def asset(release):
    if release.get("draft") is not False or release.get("prerelease") is not False:
        raise ValueError("Only published stable releases can update the editor")
    tag = release["tag_name"]
    version(tag)
    name = f"CoreCut-{tag[1:]}-Windows-x64-Portable.zip"
    url = f"https://github.com/{REPO}/releases/download/{tag}/{name}"
    matches = [a for a in release["assets"] if a["name"] == name]
    if len(matches) != 1:
        raise ValueError("No unique portable Windows package")
    a = matches[0]
    if (a.get("browser_download_url") != url or a.get("state") != "uploaded"
            or not isinstance(a.get("size"), int) or not 0 < a["size"] <= LIMIT
            or not re.fullmatch("sha256:[a-f0-9]{64}", a.get("digest") or "")):
        raise ValueError("Release identity, URL, size or SHA-256 missing")
    return tag, url, a["size"], a["digest"][7:]


def download(source, dest, size, digest):
    h = hashlib.sha256()
    with dest.open("xb") as out:
        while data := source.read(1024 * 1024):
            if len(data) > size:
                raise ValueError("Oversize package")
            h.update(data)
            out.write(data)
            size -= len(data)
    if size or h.hexdigest() != digest:
        raise ValueError("Incomplete or corrupt download")


def unpack(package, stage):
    seen = set()
    with zipfile.ZipFile(package) as archive:
        items = archive.infolist()
        if len(items) > 10000 or sum(f.file_size for f in items) > LIMIT * 2:
            raise ValueError("Unexpected archive size")
        for entry in items:
            name = entry.filename
            parts = PurePosixPath(name).parts
            if (name != entry.orig_filename or not parts or parts[0] != "CoreCut" or len(parts) < 2
                    or not re.fullmatch(r"[A-Za-z0-9._ +/\-]+", name)
                    or name.lower() in seen or stat.S_ISLNK(entry.external_attr >> 16)
                    or any(p.startswith(".") or p.endswith((".", " ")) or
                           re.fullmatch(r"(CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(\..*)?", p, re.I) for p in parts)):
                raise ValueError("Invalid or duplicate package member")
            seen.add(name.lower())
            if entry.is_dir():
                continue
            path = stage.joinpath(*parts[1:])
            path.parent.mkdir(parents=True, exist_ok=True)
            with archive.open(entry) as src, path.open("xb") as dst:
                shutil.copyfileobj(src, dst, 1024 * 1024)
    for f in ("CoreCut.exe", "LICENSE", "NOTICE.md", "portable/sound-effects/library.json"):
        if not (stage / f).is_file():
            raise ValueError("Incomplete application")
    with (stage / "CoreCut.exe").open("rb") as exe:
        if exe.read(2) != b"MZ":
            raise ValueError("Missing executable header")


def update(root):
    with urlopen(Request(API, headers={"User-Agent": "CoreCut-portable-updater"}), timeout=25) as response:
        tag, url, size, digest = asset(json.loads(response.read(2_000_000)))
    root.mkdir(parents=True, exist_ok=True)
    target = root / tag
    if any(version(f.name) > version(tag) for f in root.iterdir() if f.name.startswith("v") and f.is_dir()):
        raise ValueError("Refusing a downgrade")
    if target.exists():
        if (target / "package.sha256").read_text(encoding="ascii").strip() != digest:
            raise ValueError("Existing version has a different package digest")
        return target
    with TemporaryDirectory(dir=root) as tmp:
        package = Path(tmp) / "verified.zip"
        stage = Path(tmp) / "extracted"
        with urlopen(Request(url, headers={"User-Agent": "CoreCut-portable-updater"}), timeout=90) as response:
            if not response.geturl().startswith("https://"):
                raise ValueError("Refusing a non-HTTPS download")
            download(response, package, size, digest)
        unpack(package, stage)
        (stage / "package.sha256").write_text(digest, encoding="ascii")
        stage.rename(target)
    return target


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--launch", action="store_true", help="Also run the updated editor, including unsigned builds")
    args = parser.parse_args()
    if os.name != "nt" or not os.environ.get("LOCALAPPDATA"):
        parser.error("This updater requires Windows x64.")
    installed = update(Path(os.environ["LOCALAPPDATA"]) / "CoreCutUpdates")
    print(installed)
    if args.launch:
        subprocess.Popen([str(installed / "CoreCut.exe")], cwd=installed)
