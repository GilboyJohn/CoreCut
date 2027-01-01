# CoreCut setup for Windows x64

Install the [Microsoft Store edition](https://apps.microsoft.com/detail/9npntb7nlzzc) for Store-managed updates. It keeps its own profile. Developers can [build a private MSIX preview](STORE.md).

The setup executable installs the entire portable application for the current Windows user. Setup works offline. The Windows editor targets CPUs with AVX2. CoreCut requires the [Microsoft Visual C++ x64 runtime](https://aka.ms/vc14/vc_redist.x64.exe).

**GitHub downloads of Windows 0.2.22 require manual installation.** Both CoreCut.exe and the installer are unsigned. Windows may show **Unknown publisher**. Keep Windows protections on.

[Download Setup.exe](https://github.com/GilboyJohn/CoreCut/releases/download/v0.2.22/CoreCut-0.2.22-Windows-x64-Setup.exe) · [Download the portable ZIP](https://github.com/GilboyJohn/CoreCut/releases/download/v0.2.22/CoreCut-0.2.22-Windows-x64-Portable.zip) · [Checksums](https://github.com/GilboyJohn/CoreCut/releases/download/v0.2.22/SHA256SUMS.txt) · [Release notes](https://github.com/GilboyJohn/CoreCut/releases/tag/v0.2.22)

The download saves the file. Verify it before opening it. In PowerShell, open your download folder and run the command for the file you chose.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\CoreCut-0.2.22-Windows-x64-Setup.exe
Get-FileHash -Algorithm SHA256 -LiteralPath .\CoreCut-0.2.22-Windows-x64-Portable.zip
```

Compare the entire hash with the entry for that filename in `SHA256SUMS.txt`. Stop if it differs. A match confirms the downloaded bytes and cannot establish publisher identity. Automatic installation and the portable update launcher's `--launch` option still require trusted signatures.

- **New installation** — Open the verified installer yourself, choose **Install a new copy without importing data** and select a new, writable folder on a local drive. Setup adds a Start menu shortcut for this account. Launching CoreCut on the last page is optional.
- **Portable edition** — Extract the entire ZIP to a new writable folder. Keep all nine DLLs and the `portable` folder beside `CoreCut.exe`. Open `CoreCut.exe` to start the editor. Use Setup if you want to copy a previous profile.

<a id="upgrade-with-the-0221-source-build"></a>

## Upgrade to 0.2.22

Save your projects and close CoreCut. Allow enough space for the new application and a copy of your portable data. Open the verified installer manually.

1. On **Choose how to install CoreCut**, check the detected folder and version. Setup reads the editor version without launching it. It checks the current user’s Start menu, Programs and CoreCutUpdates folders. If several older setups qualify, the newest installed version is selected. Use **Browse** for another folder.
2. **Replace the earlier version and keep my data** is selected for a recognized setup. It stages a new application beside the original, verifies copied profile files and preserves the original path. An older version number in the folder name is normal. Check **Settings → About** for the running version.
3. **Keep both and copy my settings and portable projects** puts the new version in a separate folder. Use it for an unmarked portable ZIP or a folder with extra files at its root. **Install a new copy without importing data** starts with factory defaults.

Migration verifies the copied settings, templates, recent projects and other portable data. New factory resources take precedence on a name collision. Setup leaves external projects and linked media at their existing paths. Linked folders or unreadable files stop the copy.

Setup uses a bundled helper for profile migration and Start menu shortcuts. It saves a copy under **portable → shortcut-backups** before redirecting a standard shortcut. If another application or a custom command occupies the standard name, setup tries a versioned shortcut. Leave Windows security policies in place.

Setup checks the embedded product and version, the portable folder, both ONNX libraries and the installation marker. Versions 0.2.14 through 0.2.16 predate the marker. They qualify for replacement only at their original per-user **Programs/CoreCut VERSION** path. Setup refuses to replace a moved, linked, running, same-version or newer installation. It keeps automatic installation’s trusted-signature requirements unchanged. Silent setup still requires a fresh destination and never replaces an existing installation.

### Recover an earlier installation

A successful replacement leaves the entire original folder in **CoreCut-backup-VERSION-ID** beside the new one. Keep this backup until you have checked your projects. If switching or validation fails, setup attempts to move the original back. After a power interruption or blocked rollback, close all editors, preserve any new edits, move an incomplete installation to an unused folder and move the backup back to its exact original name. Do not open or overwrite a partial **CoreCut-stage-ID** folder.

For [in-place updates](../UPDATES.md) use **Settings → General → Version** in a signed Windows edition. The separate portable launcher installs side by side.

To remove a copy, close the editor, back up the data you need and remove only its application folder and any shortcut that still points to it. Setup has no registry-based uninstaller.

## Build from a clean portable folder

First [build and package CoreCut](../../README.md#build-on-windows) on Windows. Use an unlaunched folder with `licenses/README.txt` and the matching plain-text redistribution notices in `licenses/`. Check the origin and license of each runtime DLL before distribution. The packaging script checks the inventory, file types and sound digests. It cannot establish the provenance of the inputs.

The current source build packages the [Whisper Tiny English model](https://huggingface.co/ggerganov/whisper.cpp/blob/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-tiny.en.bin) for offline English captions. Keep the model and its [MIT license](../captions/Whisper-MIT.txt) in `studio/captions/`. The packaging script copies them to `portable/whisper-models/ggml-tiny.en.bin` and `licenses/Whisper-MIT.txt`. Setup requires both recorded SHA-256 values. The packager also copies [the title font notices](../../mobile/www/title-fonts.txt) into `licenses/title-fonts.txt`. Verify the 160 fonts and their notices with `python -I -B scripts/sync_title_fonts.py --check`. Leave both `Whisper-MIT.txt` and `title-fonts.txt` out of the separate `--licenses` directory to avoid duplicate filenames. Include the [CC0 dedication](../AUDIO-LICENSE.md) as `AUDIO-LICENSE.txt` and check that the source links in the staged notices match the release.

The current source build includes 276 factory previews. The [0.2.21 release manifest](https://github.com/GilboyJohn/CoreCut/blob/v0.2.21/studio/windows/cards.sha256) has the original 274. For the extra Source Grade preview, copy [the approved JPEG](../../src/crates/corecut/cards/corecut.source-grade.jpg) to the factory preview directory as `corecut.source-grade-d727e7c5fe0d1bc1.jpg`. Add [Party Rise](../../src/crates/corecut/cards/corecut.party-rise.jpg) as `corecut.party-rise-166261b34191e3ac.jpg`. The [0.2.20 manifest](https://github.com/GilboyJohn/CoreCut/blob/v0.2.20/studio/windows/cards.sha256) has 234. Building the expanded audio library requires Node.js 22.13 or newer alongside Python and NumPy. Start with a clean checkout so embedded shader files use LF line endings on Windows. A change to the shader bytes changes the preview filename and can trigger rendering at startup. Run `python -B -m unittest discover -s studio -p test_package_windows.py -v` before building. It checks the line endings and matches the preview list against the built-in and generated visual effects.

From the unlaunched package root, run `sha256sum -c /path/to/studio/windows/cards.sha256` in Git Bash with the path to [the manifest](cards.sha256). Expect 276 lines ending in `OK`. For 0.2.19 use [that release’s manifest](https://github.com/GilboyJohn/CoreCut/blob/v0.2.19/studio/windows/cards.sha256) and expect 233.

When assembling a release, pass `--cards` to `studio/package_windows.py` with a separate directory of **only** the 276 matching JPEGs. The packaging and setup scripts verify the names and hashes. Never supply a user profile. For development, omit the flag and CoreCut generates missing previews locally from the bundled photograph and shaders.

Download the original [NSIS 3.13 ZIP](https://sourceforge.net/projects/nsis/files/NSIS%203/3.13/nsis-3.13.zip/download). Keep it zipped. The script checks SHA-256 `ba63dffc4410ee89193e1cb5a41989991bd77c61068da17e3156d136b7b0b3d8` before unpacking the compiler into a temporary folder. The setup stub uses NSIS's zlib compression.

From the repository root, use Python 3.11 or later on x64 Windows with .NET Framework 4.8. The build verifies the Microsoft signature on the system C# compiler and compiles [Transfer.cs](Transfer.cs) for use inside setup only. Set the paths to match your build.

```powershell
$payload = 'C:\build\CoreCut'
$compiler = 'C:\build\nsis-3.13.zip'
$setup = 'C:\build\CoreCut-0.2.22-Windows-x64-Setup.exe'
$trial = Join-Path $env:TEMP ('CoreCut-test-' + [guid]::NewGuid())

python -B -m unittest discover -s studio -p test_setup.py -v
if ($LASTEXITCODE) { throw 'Setup tests failed' }
```

### Public release

For the unsigned **0.2.22** distribution, skip the signing procedure below and follow [Manual unsigned 0.2.22 release](#manual-unsigned-0222-release).

#### Signed builds

See [Signing](SIGNING.md) to sign the editor and setup with a Windows certificate. Use the approved full certificate subject exactly as Windows displays it. Confirm that identity separately with the release owner. Keep private keys, tokens and signing credentials outside the repository and release folders.

1. Sign and timestamp `CoreCut.exe` in the clean payload first. Use those same bytes in the portable ZIP and setup.
2. Supply the expected publisher and build setup. The build checks the signed editor before packaging it.

```powershell
$publisher = Read-Host 'Approved publisher certificate subject'
python -I -B studio/windows/setup.py build --publisher $publisher --nsis $compiler --payload $payload --output $setup
if ($LASTEXITCODE) { throw 'Setup build failed' }
```

3. Sign and timestamp the compiled setup with the same publisher. Point `$setup` at the final signed installer. Run the smoke test, then recheck both signatures and calculate the final checksum.

```powershell
python -I -B studio/windows/setup.py verify --publisher $publisher --payload $payload --installer $setup --destination $trial
if ($LASTEXITCODE) { throw 'Setup verification failed' }

python -I -B studio/windows/setup.py verify-signatures --publisher $publisher --payload $payload --installer $setup
if ($LASTEXITCODE) { throw 'Signature verification failed' }
Get-FileHash -Algorithm SHA256 -LiteralPath $setup
```

`verify-signatures` checks the files without running setup. Windows must validate the embedded signatures, publisher and timestamps. The script selects the newest x64 Windows SDK [SignTool](https://learn.microsoft.com/en-us/windows/win32/seccrypto/signtool) or accepts its absolute path via `--signtool`. Any warning or failure from `verify /pa /all /tw` blocks the release. Trust is evaluated on the build machine. Test again on a clean Windows machine with standard trust settings before distributing files.

### Manual unsigned 0.2.22 release

Only Windows 0.2.22 has permission to use this manual packaging option in this source revision. The flag applies to this build and its installation test. Keep signature checks enabled for automatic installation, updater launch and signed releases.

Start with a reviewed production build, the matching clean portable folder and the pinned compiler above. Retain the engine hash from the production build log. Check all runtime files, licenses and the corresponding source before publishing. Keep the old installer and any development artifacts separate.

```powershell
$editorHash = Read-Host 'Approved production CoreCut.exe SHA-256'
python -I -B studio/windows/setup.py build --manual-unsigned-0.2.22 $editorHash --nsis $compiler --payload $payload --output $setup
if ($LASTEXITCODE) { throw 'Manual setup build failed' }
$setupHash = Read-Host 'Setup SHA-256 from the successful build'
python -I -B studio/windows/setup.py verify --manual-unsigned-0.2.22 $editorHash --installer-sha256 $setupHash --payload $payload --installer $setup --destination $trial
if ($LASTEXITCODE) { throw 'Manual setup verification failed' }
```

The helper checks the workspace version, the product version embedded in each executable, both recorded digests, the manual installer description and Windows' `NotSigned` result. It installs into a fresh folder, compares the files with the original payload and verifies refusal to overwrite the existing folder. Build the portable ZIP from that same unopened payload under `CoreCut/`. Verify every extracted file against the payload and publish SHA-256 checksums with both downloads. Keep the unsigned warning visible. The separate `verify-signatures` command still requires the approved publisher.

### Private development test

Use this alternative in a separate folder only for a local trial. The explicit `--development` option skips publisher checks. Keep these artifacts private.

```powershell
python -I -B studio/windows/setup.py build --development --nsis $compiler --payload $payload --output $setup
if ($LASTEXITCODE) { throw 'Setup build failed' }

python -I -B studio/windows/setup.py verify --development --payload $payload --installer $setup --destination $trial
if ($LASTEXITCODE) { throw 'Setup verification failed' }
```

### Expected result

Use `verify` only with the installer you built and trust. It runs setup silently with an explicit destination, checks the installed paths and SHA-256 digests, then repeats the command to verify that an existing folder is refused without changing any file. Silent mode skips application launch and shortcut creation. The trial copy remains at `$trial` for further tests. Keep the original payload unopened.

The installer also writes a .corecut-installed marker containing its exact installation path in UTF-16LE. Verification checks the marker separately. The portable ZIP must omit this machine-specific file. Moving an installed folder invalidates the marker.

Run the Windows helper tests from the studio directory. The tests use synthetic files, mock publisher metadata and a temporary shortcut directory. They do not install a release or modify the real Start menu.

~~~powershell
python -B -m unittest windows.test_transfer windows.test_installer_transfer windows.test_upgrade windows.test_setup windows.test_sign test_update_windows test_package_windows
~~~
