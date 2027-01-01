# Desktop updates and playback

A new desktop profile checks [CoreCut's stable releases](https://github.com/GilboyJohn/CoreCut/releases) at startup. Disable the check in Settings. A saved choice, including a previous opt-out, wins. The desktop executable does not silently overwrite its own files.

## Installing Windows 0.2.22

This is an unsigned manual release. Windows may show **Unknown publisher**. From 0.2.21 or earlier, [download and verify Setup](../README.md#get-started-on-windows), close the editor and check that Setup found the expected folder. [Replace the older installation with a backup or keep both copies](windows/README.md#upgrade-to-0222).

In 0.2.21 and 0.2.22, choose **Check for updates** from Home or **Settings → General → Version**. A startup check can also offer a newer stable installer. **Download** retrieves that version from GitHub, checks its exact byte count and SHA-256, preserves the Windows internet zone marker and selects the file in Explorer. Files are saved in a new folder under `%LOCALAPPDATA%\CoreCutUpdates`. The editor does not close or run Setup. Save your work and close CoreCut before installing. A checksum does not verify a publisher.

## Windows in-app updates in signed builds

When a newer stable release is ready, CoreCut waits for an available moment to show the update dialog. **Later** and **Esc** leave your project open and defer that version for the session. You can also choose **Settings → General → Version → Check for updates**. An existing startup opt-out stays in effect. CoreCut Mobile previews, drafts and other prereleases do not trigger a stable update offer.

Choose **Update now** in a signed Windows x64 edition to download the newer installer. Watch the transfer in Settings or choose **Cancel**. Finish exports, voice recordings and server jobs first. Save any changes to Settings. CoreCut saves the current project before handing off the installation. A failed save leaves the editor open.

The download must match the Windows setup filename, byte count and SHA-256 digest published by the fixed GitHub repository. Windows must trust timestamped signatures on the current editor, downloaded installer and replacement editor. All three must have the same publisher subject. The updater also verifies the installer version. An unsigned or untrusted build cannot use this path. Use an independently verified [signed installer](windows/README.md) to move from an older unsigned version. On other platforms **Update now** opens the [latest stable release](https://github.com/GilboyJohn/CoreCut/releases/latest).

### Backup and recovery

The helper waits for CoreCut to exit, stages the new application beside the original, verifies copied user data and checks for another open copy. You need write access and enough space for a second installation and its data. The helper renames the old folder to **CoreCut-backup-VERSION-ID**, moves the staged version into the original location, checks the reported version and starts the updated editor. The backup retains every original file. Factory files come from the signed release. Other programs, old runtime libraries and scripts remain in the backup. Refer to [Windows setup](windows/README.md) for migration and shortcut details.

If replacing or validating the application fails, the helper attempts to restore the original folder. A power failure or file lock can interrupt recovery. Close all CoreCut windows and locate the backup beside the installation. Preserve both folders before making changes. Move an incomplete replacement to a separate, unused folder, then restore the backup to the exact original folder name. Check your projects and media before retiring a backup. A failed download, interrupted install or cancellation may leave a temporary download or staging folder. Keep those folders until you have identified the working copy and confirmed your data.

## Windows portable update launcher

On Windows x64 with Python 3.11 or later, use the [launcher in this repository](update_windows.py) for the signature checks below. The launcher attached to [Windows 0.2.15](https://github.com/GilboyJohn/CoreCut/releases/tag/v0.2.15) predates these checks. Compare release downloads against their matching `SHA256SUMS.txt` before running them.

From the repository root run

```powershell
python -I -B studio/update_windows.py
```

This contacts the fixed public GitHub Releases endpoint. It accepts a stable `vMAJOR.MINOR.PATCH` tag and its matching Windows x64 portable ZIP. It checks the reported byte count and SHA-256 before unpacking a fresh version into `%LOCALAPPDATA%\CoreCutUpdates\vMAJOR.MINOR.PATCH`. It prints the directory when ready. On a repeat run, it checks the installed version against the release digest and compares the editor and runtime DLLs with the local checksums recorded at installation. It refuses downgrades, incomplete installations and changed program files. This local check detects damaged files. It cannot protect against someone who can also rewrite the local checksums. If verification fails, close the editor, back up the version folder and move it out of `CoreCutUpdates` before retrying. There must be a matching stable release. A preview release alone will not work.

To check, install and open a signed release in one step, use

```powershell
python -I -B studio/update_windows.py --launch
```

The repository launcher asks Windows to verify an embedded Authenticode signature and timestamp before it starts the editor. It prints the verified publisher. To require a particular identity, append `--publisher "FULL CERTIFICATE SUBJECT"` using a subject confirmed independently. Without this option any publisher Windows trusts can pass this check. The ZIP hash still comes from GitHub. Keep using a trusted source for the package and its DLLs.

With unsigned 0.2.20 the download and integrity checks work, but `--launch` leaves the editor closed and exits with an error. The launcher supplied with 0.2.15 can still start unsigned files.

The updater runs only when invoked. If you are offline, open a previously verified `CoreCut.exe` directly. It leaves the old app folders alone. Back up projects and settings before switching versions. Local preferences and recent projects are separate for each portable folder.

## Preview settings

The Rust desktop editor picks initial preview settings on first run. With up to four logical processors or up to 4 GiB RAM, it selects quarter resolution and a 540p proxy target. With up to eight logical processors or up to 8 GiB RAM, it selects half resolution and 720p proxies. Otherwise it uses half resolution without proxies. Proxy generation uses local disk space. Adjust settings for your hardware. The desktop editor respects a saved software decoding preference. None of these preview settings change the output dimensions.

The [CoreCut Mobile editor](../mobile/README.md) uses a different renderer and update mechanism. See its device and storage limits before a long edit.
