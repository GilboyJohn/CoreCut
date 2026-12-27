# Desktop updates and playback

A new desktop profile checks [CoreCut's stable releases](https://github.com/GilboyJohn/CoreCut/releases) at startup. Disable the check in Settings. A saved choice, including a previous opt-out, wins. The desktop executable does not silently overwrite its own files.

## Windows portable update launcher

On Windows x64 with Python 3.11 or later, use the [launcher in this repository](update_windows.py) or the matching `update_windows.py` from the [Windows release](https://github.com/GilboyJohn/CoreCut/releases/tag/v0.2.15). Compare the download against `SHA256SUMS.txt` before running it.

From the repository root run

```powershell
python -I -B studio/update_windows.py
```

This contacts the fixed public GitHub Releases endpoint. It accepts a stable `vMAJOR.MINOR.PATCH` tag and its matching Windows x64 portable ZIP. It checks the reported byte count and SHA-256 before unpacking a fresh version into `%LOCALAPPDATA%\CoreCutUpdates\vMAJOR.MINOR.PATCH`. It prints the directory when ready. On a repeat run, it checks the installed version against the release digest and compares the editor and runtime DLLs with the local checksums recorded at installation. It refuses downgrades, incomplete installations and changed program files. This local check detects damaged files. It cannot protect against someone who can also rewrite the local checksums. If verification fails, close the editor, back up the version folder and move it out of `CoreCutUpdates` before retrying. There must be a matching stable release. A preview release alone will not work.

To check, install and open the latest version in one step each time, use

```powershell
python -I -B studio/update_windows.py --launch
```

Use this command as your launch shortcut only if you trust the repository and accept potentially unsigned Windows builds. The hash comes from the same GitHub release and is no substitute for a publisher signature. The updater runs only when invoked. If you are offline, open a previously installed `CoreCut.exe` directly. It leaves the old app folders alone. Back up projects and settings before switching versions. Local preferences and recent projects are separate for each portable folder.

## Preview settings

The Rust desktop editor picks initial preview settings on first run. With up to four logical processors or up to 4 GiB RAM, it selects quarter resolution and a 540p proxy target. With up to eight logical processors or up to 8 GiB RAM, it selects half resolution and 720p proxies. Otherwise it uses half resolution without proxies. Proxy generation uses local disk space. Adjust settings for your hardware. The desktop editor respects a saved software decoding preference. None of these preview settings change the output dimensions.

The [Touch editor](../mobile/README.md) uses a different renderer and update mechanism. See its device and storage limits before a long edit.
