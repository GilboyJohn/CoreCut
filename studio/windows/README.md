# CoreCut setup for Windows x64

The setup executable puts the entire portable application in a new folder for the current Windows user. Setup works offline. The Windows 0.2.15 editor targets CPUs with AVX2. CoreCut requires the [Microsoft Visual C++ x64 runtime](https://aka.ms/vc14/vc_redist.x64.exe).

1. Verify the downloaded installer against the release's SHA-256 checksums.
2. Run **CoreCut-0.2.15-Windows-x64-Setup.exe**. Use the suggested location under `%LOCALAPPDATA%\Programs\CoreCut 0.2.15` or choose a new, writable folder on a local drive.
3. On the last page, choose whether to launch the editor and create a Start menu shortcut. You can also open `CoreCut.exe` in the installation folder.

For side-by-side portable updates, see the [optional Windows launcher](../UPDATES.md). Keep projects outside the app folder. For upgrades, keep the old folder until you have checked your projects and backed up any settings, templates, presets, downloaded files or media you need. A shortcut with the same name stays intact.

To remove a copy, close the editor, back up the data you need and remove only its application folder and optional shortcut. Setup has no registry-based uninstaller.

## Build from a clean portable folder

First [build and package CoreCut](../../README.md#build-on-windows) on Windows. Use an unlaunched folder with `licenses/README.txt` and the matching plain-text redistribution notices in `licenses/`. Check the origin and license of each runtime DLL before distribution. The packaging script checks the inventory, file types and sound digests. It cannot establish the provenance of the inputs.

Download the original [NSIS 3.13 ZIP](https://sourceforge.net/projects/nsis/files/NSIS%203/3.13/nsis-3.13.zip/download). Keep it zipped. The script checks SHA-256 `ba63dffc4410ee89193e1cb5a41989991bd77c61068da17e3156d136b7b0b3d8` before unpacking the compiler into a temporary folder. The setup stub uses NSIS's zlib compression.

From the repository root, use Python 3.11 or later. Set the paths to match your build.

```powershell
$payload = 'C:\build\CoreCut'
$compiler = 'C:\build\nsis-3.13.zip'
$setup = 'C:\build\CoreCut-0.2.15-Windows-x64-Setup.exe'
$trial = Join-Path $env:TEMP ('CoreCut-test-' + [guid]::NewGuid())

python -B -m unittest discover -s studio -p test_setup.py -v
if ($LASTEXITCODE) { throw 'Setup tests failed' }

python -I -B studio/windows/setup.py build --nsis $compiler --payload $payload --output $setup
if ($LASTEXITCODE) { throw 'Setup build failed' }

python -I -B studio/windows/setup.py verify --payload $payload --installer $setup --destination $trial
if ($LASTEXITCODE) { throw 'Setup verification failed' }

Get-FileHash -Algorithm SHA256 -LiteralPath $setup
```

Use `verify` only with the installer you built and trust. It runs setup silently with an explicit destination, checks the installed paths and SHA-256 digests, then repeats the command to verify that an existing folder is refused without changing any file. Silent mode skips application launch and shortcut creation. The trial copy remains at `$trial` for further tests. Keep the original payload unopened.
