# SPDX-License-Identifier: AGPL-3.0-or-later
"""Build a single-thread Whisper worker from CoreCut's pinned desktop sources.

Use Emscripten 4.0.12, CMake 3.31, Ninja and Python 3.11+. Supply a local
ggml-base-q5_1.bin from the upstream revision below. No network model loader.
After updating the runtime, run python mobile/version.py and the mobile tests.
"""
from pathlib import Path
import argparse
import hashlib
import re
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
CPP = HERE.parent / "src/patches/whisper-rs-sys/whisper.cpp"
WWW = HERE / "www"
MODEL = "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898"
UPSTREAM = "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base-q5_1.bin"


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def write_clean(path, text):
    # Normalize whitespace in generated files across Emscripten hosts.
    clean = "\n".join(line.rstrip() for line in text.splitlines()).rstrip() + "\n"
    path.write_text(clean, encoding="utf8", newline="\n")


def build(model, work):
    if digest(model) != MODEL:
        raise SystemExit("Unexpected model. Supply the exact file from " + UPSTREAM)
    src = work / "whisper"
    shutil.copytree(CPP, src)
    # The upstream example uses pthreads, which depend on SharedArrayBuffer
    # and cross-origin isolation. Our module runs on one dedicated worker.
    config = src / "CMakeLists.txt"
    cmake = config.read_text(encoding="utf8").replace(" -pthread\"", "\"")
    cmake = cmake.replace("-s TOTAL_STACK=", "-sSTACK_SIZE=")
    # Emscripten 4.0.12 advertises x86 to CMake by default. Explicitly
    # select ggml's SIMD kernels for the Q5 model instead of scalar fallback.
    cmake = cmake.replace("if (EMSCRIPTEN)", """if (EMSCRIPTEN)
    set(CMAKE_SYSTEM_PROCESSOR wasm32)
    add_compile_options("-ffile-prefix-map=${CMAKE_CURRENT_SOURCE_DIR}=whisper.cpp")
""", 1)
    shutil.copyfile(HERE / "whisper-bridge.cpp", src / "bridge.cpp")
    config.write_text(cmake + """
add_executable(whisper-runtime bridge.cpp)
target_link_libraries(whisper-runtime PRIVATE whisper)
target_link_options(whisper-runtime PRIVATE
    -O1 -Wl,--threads=1 --no-entry -sSTRICT -sEXPORT_ES6 -sENVIRONMENT=worker -sALLOW_MEMORY_GROWTH
    -sDYNAMIC_EXECUTION=0 -sFILESYSTEM=0 -sINCOMING_MODULE_JS_API=wasmBinary,print,printErr
    -sEXPORTED_RUNTIME_METHODS=HEAPU8,UTF8ToString
    -sEXPORTED_FUNCTIONS=_malloc,_free,_cc_load,_cc_decode,_cc_start,_cc_end,_cc_text,_cc_probability)
""", encoding="utf8", newline="\n")
    emcmake = shutil.which("emcmake")
    if not emcmake:
        raise SystemExit("Activate Emscripten 4.0.12 first.")
    subprocess.run([emcmake, "cmake", "-S", "whisper", "-B", "build", "-G", "Ninja",
                    "-DWHISPER_BUILD_TESTS=OFF", "-DWHISPER_BUILD_EXAMPLES=OFF",
                    "-DWHISPER_BUILD_SERVER=OFF", "-DGGML_OPENMP=OFF", "-DGGML_NATIVE=OFF",
                    "-DCMAKE_C_FLAGS=-msimd128", "-DCMAKE_CXX_FLAGS=-msimd128",
                    "-DCMAKE_BUILD_TYPE=Release"], cwd=work, check=True)
    subprocess.run(["cmake", "--build", "build", "--target", "whisper-runtime", "-j2"],
                   cwd=work, check=True)
    for ext in ["js", "wasm"]:
        name = "whisper-runtime." + ext
        asset = next((work / "build").rglob(name))
        raw = asset.read_bytes()
        if any(prefix in raw for prefix in (src.as_posix().encode(), str(src).encode())):
            raise SystemExit("The compiler embedded a local path in " + name)
        if ext == "js":
            write_clean(WWW / name, asset.read_text(encoding="utf8"))
        else:
            shutil.copyfile(asset, WWW / name)
    shutil.copyfile(model, WWW / "whisper-base.bin")
    wasm = digest(WWW / "whisper-runtime.wasm")
    print("Worker digests:", wasm, MODEL)
    worker = WWW / "whisper-worker.js"
    contents = worker.read_text(encoding="utf8")
    for name, value in (("wasmHash", wasm), ("modelHash", MODEL)):
        contents, count = re.subn(r"(?m)^const " + name + r"='[^']*'$",
                                  f"const {name}='{value}'", contents)
        if count != 1:
            raise SystemExit("Check " + name + " in whisper-worker.js")
    worker.write_text(contents, encoding="utf8", newline="\n")
    license_file = Path(emcmake).resolve().parent / "LICENSE"
    if not license_file.is_file():
        raise SystemExit("Use the pinned emsdk toolchain including the Emscripten LICENSE.")
    notice = ("CoreCut Mobile · Local Whisper captions\n\nWhisper Base multilingual, quantized Q5_1\n"
              + UPSTREAM + "\nSHA-256 " + MODEL + "\n\n"
              + (HERE.parent / "studio/captions/Whisper-MIT.txt").read_text(encoding="utf8")
              + "\n\nwhisper.cpp and ggml · https://github.com/ggml-org/whisper.cpp\n"
              + (CPP / "LICENSE").read_text(encoding="utf8")
              + "\n\nEmscripten 4.0.12 · https://github.com/emscripten-core/emscripten\n"
              + license_file.read_text(encoding="utf8"))
    write_clean(WWW / "whisper-license.txt", notice)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        build(args.model, Path(tmp))
