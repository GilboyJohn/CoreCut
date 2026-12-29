# SPDX-License-Identifier: AGPL-3.0-or-later
"""Bind the service worker revision to this exact set of public files."""
import base64
import hashlib
import json
from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parent / "www"
worker = root / "sw.js"
original = worker.read_text(encoding="utf8")
pattern = r"(?m)^const revision='[a-z0-9]+'$"
template = re.sub(pattern, "const revision='development'", original)
integrity_pattern = r"(?m)^const integrity=\{.*\}$"
template = re.sub(integrity_pattern, "const integrity={}", template)
names = set(re.findall(r"'([^']+)'", re.search(r"const files=\[(.*)\]", template)[1]))
actual = {p.name for p in root.iterdir() if p != worker}
if names != actual:
    raise SystemExit(f"Unexpected or missing files: {names ^ actual}")
h = hashlib.sha256(template.encode())
integrity = {}
for name in sorted(names):
    data = (root / name).read_bytes()
    if name.endswith((".js", ".css", ".html", ".webmanifest")):
        # The service worker verifies the bytes served, including line endings.
        if b"\r\n" in data:
            raise SystemExit(f"Save mobile/www/{name} with LF line endings before packaging")
    digest = hashlib.sha256(data).digest()
    h.update(name.encode() + b"\0" + digest)
    integrity[name] = "sha256-" + base64.b64encode(digest).decode("ascii")
revision = h.hexdigest()[:20]
new = re.sub(pattern, f"const revision='{revision}'", template)
new = re.sub(integrity_pattern, "const integrity=" + json.dumps(integrity, separators=(",", ":")), new)
if "--check" in sys.argv:
    if new != original:
        raise SystemExit("Update the cache by running python mobile/version.py")
else:
    worker.write_text(new, encoding="utf8", newline="\n")
print(f"CoreCut Mobile {revision}")
