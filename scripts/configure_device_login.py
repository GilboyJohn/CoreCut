# SPDX-License-Identifier: AGPL-3.0-or-later
"""Pin a public Auth0 device client in a clean, isolated build checkout."""
import argparse
from pathlib import Path
import re
import subprocess
import sys


def configure(root, domain, client_id):
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,61}[a-z0-9](?:\.[a-z0-9-]+)?\.auth0\.com", domain):
        raise ValueError("Use the public tenant hostname without a path or protocol.")
    if not re.fullmatch(r"[A-Za-z0-9_-]{16,96}", client_id):
        raise ValueError("Use the public Native application client ID.")
    origin = "https://" + domain
    edits = [
        ("www/device-auth.js", "{domain:'',clientId:''}",
         "{domain:'%s',clientId:'%s'}" % (domain, client_id)),
        ("www/index.html", "connect-src 'self';", "connect-src 'self' %s;" % origin),
        ("android/Editor.java", 'LOGIN_ORIGIN=""', 'LOGIN_ORIGIN="%s"' % origin),
    ]
    inputs = {}
    outputs = {}
    for name, old, new in edits:
        path = root / name
        original = path.read_bytes()
        if original.count(old.encode()) != 1:
            raise ValueError("Use a fresh unconfigured checkout. Check " + name)
        inputs[path] = original
        outputs[path] = original.replace(old.encode(), new.encode())
    worker = root / "www/sw.js"
    inputs[worker] = worker.read_bytes()
    try:
        for path, content in outputs.items():
            path.write_bytes(content)
        subprocess.run([sys.executable, "-I", "-B", root / "version.py"], check=True)
    except BaseException:
        for path, content in inputs.items():
            path.write_bytes(content)
        raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--domain", required=True)
    parser.add_argument("--client-id", required=True, help="Public client ID only")
    args = parser.parse_args()
    configure(Path(__file__).resolve().parents[1] / "mobile", args.domain, args.client_id)
