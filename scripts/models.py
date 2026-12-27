#!/usr/bin/env python3
"""Check optional model pins, populate a local cache, or generate a release manifest.

    scripts/models.py --check                 # the table against the engine
    scripts/models.py mirror --out dir        # cache verified files locally
    scripts/models.py release-manifest \\
        --version 0.2.1 --tag v0.2.1 \\
        --bundles dir --out manifest.json     # what a release describes

The desktop app downloads optional models from their original publishers
on demand. This script compares models/manifest.toml with the engine tables.
It does not publish files or update the trusted hashes.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import re
import sys
try:
    import tomllib
except ModuleNotFoundError:
    try:
        import tomli as tomllib
    except ModuleNotFoundError:
        tomllib = None
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "models" / "manifest.toml"
CRATES = ROOT / "src" / "crates"

# Only application binaries use GitHub release asset URLs.
REPO = "GilboyJohn/CoreCut"

# Where each family's table lives in the engine, for --check.
TABLES = {
    "cutout": CRATES / "corecut-vision" / "src" / "models.rs",
    "chatterbox": CRATES / "corecut-speech" / "src" / "chatterbox.rs",
    "whisper": CRATES / "corecut-speech" / "src" / "transcribe.rs",
    "parakeet": CRATES / "corecut-speech" / "src" / "parakeet.rs",
    "kokoro": CRATES / "corecut-speech" / "src" / "kokoro" / "mod.rs",
    "pocket": CRATES / "corecut-speech" / "src" / "pocket.rs",
}

# Platform, architecture, installer type and versioned filename.
BUNDLES = [
    ("macos", "arm64", "dmg", "CoreCut-{v}-macos-arm64.dmg"),
    ("macos", "x86_64", "dmg", "CoreCut-{v}-macos-x86_64.dmg"),
    ("linux", "x86_64", "deb", "CoreCut-{v}-linux-x86_64.deb"),
    ("linux", "x86_64", "rpm", "CoreCut-{v}-linux-x86_64.rpm"),
    ("linux", "x86_64", "appimage", "CoreCut-{v}-x86_64.AppImage"),
    ("linux", "x86_64", "pacman", "CoreCut-{v}-linux-x86_64.pkg.tar.zst"),
    ("linux", "aarch64", "deb", "CoreCut-{v}-linux-aarch64.deb"),
    ("linux", "aarch64", "rpm", "CoreCut-{v}-linux-aarch64.rpm"),
    ("linux", "aarch64", "appimage", "CoreCut-{v}-aarch64.AppImage"),
    ("linux", "aarch64", "pacman", "CoreCut-{v}-linux-aarch64.pkg.tar.zst"),
    ("windows", "x86_64", "setup", "CoreCut-{v}-windows-x86_64-setup.exe"),
    ("windows", "x86_64", "msi", "CoreCut-{v}-windows-x86_64.msi"),
    ("windows", "aarch64", "setup", "CoreCut-{v}-windows-aarch64-setup.exe"),
    ("windows", "aarch64", "msi", "CoreCut-{v}-windows-aarch64.msi"),
    ("android", "arm64", "apk", "CoreCut-{v}-android-arm64.apk"),
]


def table() -> dict:
    text = MANIFEST.read_text(encoding="utf-8")
    if tomllib is not None:
        return tomllib.loads(text)
    data: dict = {"model": []}
    current: dict | None = None
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line == "[[model]]":
            current = {}
            data["model"].append(current)
            continue
        if "=" in line:
            k, v = line.split("=", 1)
            k = k.strip()
            v = v.strip()
            if v.startswith('"') and v.endswith('"'):
                val = v[1:-1]
            elif v.isdigit():
                val = int(v)
            else:
                val = v
            if current is not None:
                current[k] = val
            else:
                data[k] = val
    return data


def hf_mirror(url: str) -> str | None:
    """`url` through hf-mirror.com, for a Hugging Face URL; None otherwise."""
    for host in ("https://huggingface.co/", "https://hf.co/"):
        if url.startswith(host):
            return "https://hf-mirror.com/" + url[len(host):]
    return None


def asset_url(release: str, file: str) -> str:
    return f"https://github.com/{REPO}/releases/download/{release}/{file}"


def engine_id(model: dict) -> str:
    """What the engine calls this model.

    The engine's own tables are keyed the way each family's upstream names
    things - a cutout model by its file, a Kokoro bundle and a whisper model
    by the id their archive name is built from - so the id is read back out
    of the file rather than stored twice.
    """
    file = model["file"]
    if model["family"] == "tts":
        return file.removesuffix(".tar.bz2")
    if model["family"] == "whisper":
        return file.removeprefix("ggml-").removesuffix(".bin")
    return file


def digest(path: pathlib.Path) -> str:
    sha = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            sha.update(block)
    return sha.hexdigest()


# ── check ────────────────────────────────────────────────────────────────


def check() -> int:
    data = table()
    models = data.get("model", [])
    failed = 0

    def bad(message: str) -> None:
        nonlocal failed
        print(f"    {message}")
        failed = 1

    if not models:
        bad("the table has no models")

    for field in ("id", "family", "file", "bytes", "sha256", "licence", "upstream"):
        for model in models:
            if field not in model:
                bad(f"{model.get('id', '?')!r} has no {field}")

    for key in ("id", "file"):
        seen: dict[str, int] = {}
        for model in models:
            seen[model.get(key, "")] = seen.get(model.get(key, ""), 0) + 1
        for value, count in seen.items():
            if count > 1:
                bad(f"{value!r} is the {key} of {count} models; ids and file names must be unique")

    for model in models:
        if model.get("family") not in TABLES:
            bad(f"{model['id']!r} is in family {model.get('family')!r}, which no engine table owns")
        upstream = str(model.get("upstream", ""))
        if not upstream.startswith("https://"):
            bad(f"{model['id']!r} has no https upstream")
        if hf_mirror(upstream) and not re.search(r"/resolve/[0-9a-f]{40}/", upstream):
            bad(f"{model['id']!r} has no pinned Hugging Face commit")
        if model.get("bytes", 0) <= 0:
            bad(f"{model['id']!r} has no size")
        sha = model.get("sha256", "")
        if not re.fullmatch(r"[0-9a-f]{64}", sha):
            bad(f"{model['id']!r} has a sha256 that is not 64 hex digits")

    # Check the manifest against the model ids and digests in the engine.
    for family, path in TABLES.items():
        rows = [model for model in models if model.get("family") == family]
        text = re.split(r'\n(?:#\[cfg\(test\)\]\s*)?mod tests?\s*\{', path.read_text(encoding="utf-8"))[0]
        # An id may be a string constant rather than a literal, as the
        # Pocket row's is: resolve `const NAME: &str = "..."` first.
        consts = dict(re.findall(r'const (\w+): &str = "([^"]+)"', text))
        ids = set(re.findall(r'^\s*(?:pub )?id: "([^"]+)"', text, re.M))
        ids |= {consts[name] for name in re.findall(r'^\s*(?:pub )?id: (\w+),', text, re.M) if name in consts}
        if family == "cutout":
            ids = set(re.findall(r'^\s*file: "([^"]+)"', text, re.M))
        wanted = {engine_id(model) for model in rows}
        for missing in sorted(wanted - ids):
            bad(f"{path.relative_to(ROOT)} has no model {missing!r}")
        for extra in sorted(ids - wanted):
            bad(f"{extra!r} is in {path.relative_to(ROOT)} and not in the table")
        for model in rows:
            sha = model.get("sha256", "")
            if sha and f'sha256: "{sha}"' not in text:
                bad(f"{path.relative_to(ROOT)} does not carry the digest of {model['id']!r}")

    total = sum(model.get("bytes", 0) for model in models)
    print(f"{len(models)} optional model files, {total / 1e9:.2f} GB")
    return failed


# ── mirror ───────────────────────────────────────────────────────────────


def stream(url: str, into: pathlib.Path) -> tuple[int, str]:
    sha = hashlib.sha256()
    received = 0
    request = urllib.request.Request(url, headers={"User-Agent": f"corecut-models ({REPO})"})
    with urllib.request.urlopen(request) as response, into.open("wb") as handle:
        while True:
            block = response.read(1024 * 1024)
            if not block:
                break
            handle.write(block)
            sha.update(block)
            received += len(block)
    return received, sha.hexdigest()


def mirror(out: pathlib.Path, only: list[str]) -> int:
    data = table()
    models = [m for m in data["model"] if not only or m["family"] in only or m["id"] in only]
    out.mkdir(parents=True, exist_ok=True)
    failed = 0
    for model in models:
        expected = model.get("sha256", "")
        if not re.fullmatch(r"[0-9a-f]{64}", expected):
            print(f"{model['id']}: missing or invalid sha256", file=sys.stderr)
            failed = 1
            continue
        target = out / model["file"]
        print(f"{model['id']}: {model['upstream']}")
        partial = target.with_suffix(target.suffix + ".part")
        try:
            received, sha = stream(model["upstream"], partial)
        except Exception as error:  # noqa: BLE001 - the report is the point
            partial.unlink(missing_ok=True)
            print(f"    could not fetch: {error}", file=sys.stderr)
            failed = 1
            continue
        if expected != sha:
            partial.unlink(missing_ok=True)
            print(f"    expected sha256 {expected}, got {sha}", file=sys.stderr)
            failed = 1
            continue
        partial.replace(target)
        print(f"    {received} bytes, sha256 {sha}")
        if received != model["bytes"]:
            # Not fatal - the table's size is for a progress bar before the
            # server says - but a large drift means the row is stale.
            print(f"    note: table says {model['bytes']} bytes, upstream sent {received}")
    return failed


# ── release manifest ─────────────────────────────────────────────────────


def release_manifest(version: str, tag: str, bundles: pathlib.Path | None) -> dict:
    data = table()

    # platform -> architecture -> kind -> the file, so a reader asks for
    # the one it installs with: binaries.linux.x86_64.deb.
    binaries: dict[str, dict] = {}
    for platform, arch, kind, stem in BUNDLES:
        file = stem.format(v=version)
        entry = {
            "file": file,
            "url": asset_url(tag, file),
        }
        if bundles is not None:
            path = bundles / file
            if path.exists():
                entry["bytes"] = path.stat().st_size
                entry["sha256"] = digest(path)
            else:
                # A target that did not build is absent rather than a row
                # promising a file that is not there.
                continue
        binaries.setdefault(platform, {}).setdefault(arch, {})[kind] = entry

    models = {}
    for model in data["model"]:
        models[model["id"]] = {
            "family": model["family"],
            "file": model["file"],
            "bytes": model["bytes"],
            "sha256": model["sha256"],
            "licence": model["licence"],
            "url": model["upstream"],
            "upstream": model["upstream"],
            # Every place the file can be fetched from, best first: the
            # app's own order, for anything that reads this instead of the
            # app. hf-mirror.com carries whatever Hugging Face does.
            "sources": [
                url
                for url in [
                    model["upstream"],
                    hf_mirror(model["upstream"]),
                ]
                if url
            ],
        }

    return {
        # 2: a target holds one row per kind of file, not one file.
        "schema": 2,
        "product": "CoreCut",
        "version": version,
        "tag": tag,
        "binaries": binaries,
        "models": models,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="the table against the engine")
    sub = parser.add_subparsers(dest="command")

    fill = sub.add_parser("mirror", help="cache verified files locally")
    fill.add_argument("--out", type=pathlib.Path, required=True)
    fill.add_argument("--only", action="append", default=[], help="a family or an id; repeatable")

    emit = sub.add_parser("release-manifest", help="the manifest.json a release carries")
    emit.add_argument("--version", required=True)
    emit.add_argument("--tag", required=True)
    emit.add_argument("--bundles", type=pathlib.Path)
    emit.add_argument("--out", type=pathlib.Path)

    args = parser.parse_args()
    if args.command == "mirror":
        return mirror(args.out, args.only)
    if args.command == "release-manifest":
        manifest = release_manifest(args.version, args.tag, args.bundles)
        text = json.dumps(manifest, indent=2) + "\n"
        if args.out:
            args.out.write_text(text, encoding="utf-8")
            print(f"{args.out}: {len(manifest['binaries'])} platforms, {len(manifest['models'])} models")
        else:
            print(text, end="")
        return 0
    return check()


if __name__ == "__main__":
    sys.exit(main())
