# SPDX-License-Identifier: AGPL-3.0-or-later
"""Bind the service worker revision to this exact set of public files."""
import hashlib
from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parent / "www"
worker = root / "sw.js"
original = worker.read_text(encoding="utf8")
pattern = r"(?m)^const revision='[a-z0-9]+'$"
template = re.sub(pattern, "const revision='development'", original)
names = set(re.findall(r"'([^']+)'", re.search(r"const files=\[(.*)\]", template)[1]))
actual = {p.name for p in root.iterdir() if p != worker}
if names != actual:
    raise SystemExit(f"Unexpected or missing files: {names ^ actual}")
h = hashlib.sha256(template.encode())
for name in sorted(names):
    data = (root / name).read_bytes()
    if name.endswith((".js", ".css", ".html", ".webmanifest")):
        data = data.replace(b"\r\n", b"\n")
    h.update(name.encode() + b"\0" + hashlib.sha256(data).digest())
revision = h.hexdigest()[:20]
new = re.sub(pattern, f"const revision='{revision}'", template)
if "--check" in sys.argv:
    if new != original:
        raise SystemExit("Update the cache by running python mobile/version.py")
else:
    worker.write_text(new, encoding="utf8", newline="\n")
print(f"CoreCut Touch {revision}")
