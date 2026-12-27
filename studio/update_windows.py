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


def ordinary(path, *, directory=False):
    info = path.lstat()
    kind = stat.S_ISDIR if directory else stat.S_ISREG
    if not kind(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError(f"Expected a local, non-redirected path for {path.name}")


def programs(folder):
    """Check the installed runtime while leaving user preferences and projects alone."""
    ordinary(folder, directory=True)
    for sub in (folder / "portable", folder / "portable/sound-effects"):
        ordinary(sub, directory=True)
    for name in ("CoreCut.exe", "LICENSE", "NOTICE.md", "portable/sound-effects/library.json"):
        ordinary(folder / name)
    with (folder / "CoreCut.exe").open("rb") as exe:
        if exe.read(2) != b"MZ":
            raise ValueError("Missing executable header")
    files = {}
    for path in folder.iterdir():
        if path.suffix.lower() in (".exe", ".dll"):
            ordinary(path)
            with path.open("rb") as source:
                files[path.name] = hashlib.file_digest(source, "sha256").hexdigest()
    return files


def verify_install(folder, digest):
    try:
        ordinary(folder, directory=True)
        package_hash = folder / "package.sha256"
        inventory = folder / "runtime.json"
        ordinary(package_hash)
        ordinary(inventory)
        if package_hash.read_text(encoding="ascii").strip() != digest:
            raise ValueError("Existing version has a different package digest")
        if json.loads(inventory.read_text(encoding="ascii")) != programs(folder):
            raise ValueError("The installed executable or runtime libraries changed")
    except OSError as error:
        raise ValueError("Incomplete installation. Back up the folder and move it before retrying.") from error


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
    try:
        return programs(stage)
    except OSError as error:
        raise ValueError("Incomplete application") from error


def update(root):
    with urlopen(Request(API, headers={"User-Agent": "CoreCut-portable-updater"}), timeout=25) as response:
        tag, url, size, digest = asset(json.loads(response.read(2_000_000)))
    root.mkdir(parents=True, exist_ok=True)
    target = root / tag
    if any(version(f.name) > version(tag) for f in root.iterdir() if f.name.startswith("v") and f.is_dir()):
        raise ValueError("Refusing a downgrade")
    if os.path.lexists(target):
        verify_install(target, digest)
        return target
    with TemporaryDirectory(dir=root) as tmp:
        package = Path(tmp) / "verified.zip"
        stage = Path(tmp) / "extracted"
        with urlopen(Request(url, headers={"User-Agent": "CoreCut-portable-updater"}), timeout=90) as response:
            if not response.geturl().startswith("https://"):
                raise ValueError("Refusing a non-HTTPS download")
            download(response, package, size, digest)
        files = unpack(package, stage)
        with (stage / "runtime.json").open("x", encoding="ascii") as inventory:
            json.dump(files, inventory, sort_keys=True)
        with (stage / "package.sha256").open("x", encoding="ascii") as marker:
            marker.write(digest)
        stage.rename(target)
    return target


def launch(installed, publisher=None):
    """Run the editor only after Windows verifies a timestamped signature."""
    exe = installed / "CoreCut.exe"
    shell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    script = """
$ErrorActionPreference = 'Stop'
$env:PSModulePath = "$PSHOME/Modules"
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$s = Get-AuthenticodeSignature -LiteralPath $env:CORECUT_VERIFY_FILE
if ($s.Status -ne 'Valid' -or $s.SignatureType -ne 'Authenticode' -or
    !$s.TimeStamperCertificate -or !$s.SignerCertificate.Subject -or
    $s.SignerCertificate.Subject -eq $s.SignerCertificate.Issuer) { exit 1 }
[Console]::Write($s.SignerCertificate.Subject)
"""
    try:
        result = subprocess.run([str(shell), "-NoProfile", "-NonInteractive", "-Command", script],
                                env={**os.environ, "CORECUT_VERIFY_FILE": str(exe.absolute())},
                                stdout=subprocess.PIPE, encoding="utf-8", timeout=90, check=True)
    except subprocess.SubprocessError as error:
        raise ValueError("Windows could not confirm a trusted, timestamped publisher. "
                         "The downloaded editor was left closed.") from error
    if not result.stdout.strip() or (publisher is not None and result.stdout != publisher):
        raise ValueError("Unexpected publisher. The downloaded editor was left closed.")
    print(f"Verified publisher: {result.stdout}")
    subprocess.Popen([str(exe)], cwd=installed)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--launch", action="store_true", help="Run only after Windows verifies the editor signature")
    parser.add_argument("--publisher", help="With --launch, require this exact certificate subject")
    args = parser.parse_args()
    if os.name != "nt" or not os.environ.get("LOCALAPPDATA"):
        parser.error("This updater requires Windows x64.")
    if args.publisher is not None and (not args.launch or not args.publisher.strip()):
        parser.error("--publisher requires --launch and a nonempty certificate subject.")
    try:
        installed = update(Path(os.environ["LOCALAPPDATA"]) / "CoreCutUpdates")
        print(installed)
        if args.launch:
            launch(installed, args.publisher)
    except (OSError, ValueError, KeyError, zipfile.BadZipFile) as error:
        parser.exit(1, f"CoreCut update stopped. {error}\n")
