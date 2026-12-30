# SPDX-License-Identifier: AGPL-3.0-or-later
"""Build the local-only Vosk worker from pinned upstream distribution files.

Supply vosk-browser-0.0.8.tgz (npm pack vosk-browser@0.0.8 --ignore-scripts),
vosk-model-small-en-us-0.15.zip (alphacephei.com/vosk/models/) and the
Apache 2.0 license (www.apache.org/licenses/LICENSE-2.0.txt). No installs.
"""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import struct
import tarfile
import zipfile

parser = argparse.ArgumentParser(description=__doc__)
for option in ("package", "model", "license"):
    parser.add_argument(option, type=Path)
args = parser.parse_args()
www = Path(__file__).resolve().parent / "www"


def checked(path, digest):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise SystemExit("Unexpected input bytes in " + path.name)
    return raw


checked(args.package, "fd16fc7e64c935d7a79cf07c8f67d84232b6485376a59144af8a234979a9a4b4")
model = checked(args.model, "30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498")
license_text = checked(args.license, "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30")
with tarfile.open(args.package) as pkg:
    source = pkg.extractfile("package/dist/vosk.js").read().decode()
code = base64.b64decode(re.search("WorkerFactory = createBase64WorkerFactory[(]'(.*?)'", source)[1]).decode()
# Isolate the Emscripten module. CoreCut handles PCM and lifecycle, with no
# microphone access, network model loader, dynamic script creation or IDBFS.
module = max(code.splitlines(), key=len).strip()
binary = re.search('wasmBinaryFile="data:application/octet-stream;base64,(.*?)"', module)
wasm = base64.b64decode(binary[1])
module = module.replace(binary[0], 'wasmBinaryFile="speech.wasm"')
a = module.index("function createNamedFunction(")
b = module.index("var emval_free_list", a)
module = module[:a] + "function createNamedFunction(name,body){return function(){return body.apply(this,arguments)}}" + module[b:]
if "new Function(" in module or "eval(" in module:
    raise SystemExit("Unexpected dynamic code")
files = []
with zipfile.ZipFile(args.model) as z:
    for f in z.infolist():
        if f.is_dir() or f.filename.endswith("/README"):
            continue
        name = f.filename.split("/", 1)[1]
        if not re.fullmatch(r"(?:am|graph|graph/phones|conf|ivector)/[A-Za-z0-9_.]+", name):
            raise ValueError(name)
        local = f.header_offset
        start = local + 30 + sum(struct.unpack_from("<HH", model, local + 26))
        if f.compress_type not in (0, 8):
            raise ValueError(name)
        files.append((name, start, f.compress_size, f.file_size, f.compress_type))

notice = """CoreCut speech package
Vosk API and vosk-model-small-en-us-0.15, Alpha Cephei Inc.
https://alphacephei.com/vosk/models | https://github.com/alphacep/vosk-api
Vosk Browser 0.0.8, Ciaran O'Reilly, https://github.com/ccoreilly/vosk-browser
Kaldi, authors listed at https://github.com/kaldi-asr/kaldi/blob/master/COPYING
Modified for CoreCut. The WebAssembly and unmodified model are separate
assets. The wrapper uses no dynamic JavaScript and reads local PCM only.
Rebuild instructions in mobile/prepare-speech.py.

"""
(www / "speech-license.txt").write_bytes(notice.encode() + license_text)
(www / "speech.wasm").write_bytes(wasm)
(www / "speech-en.bin").write_bytes(model)
glue = """// Modified vosk-browser 0.0.8 Emscripten bridge. See speech-license.txt.
// Rebuild using prepare-speech.py. Extracted WASM, no dynamic JavaScript.
function LoadVosk(LoadVosk){
var _scriptDir=self.location.href;
""" + module + "\nreturn LoadVosk.ready\n}\n"
glue += "const parts=" + json.dumps(files, separators=(",", ":")) + "\n"
for key, data in (("engineHash", wasm), ("packHash", model)):
    glue += "const " + key + "='" + hashlib.sha256(data).hexdigest() + "'\n"
(www / "speech-runtime.js").write_text(glue, encoding="utf8", newline="\n")
