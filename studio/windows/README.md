# CoreCut setup for Windows x64

The setup executable puts the entire portable application in a new folder for the current Windows user. Setup works offline. The Windows editor targets CPUs with AVX2. CoreCut requires the [Microsoft Visual C++ x64 runtime](https://aka.ms/vc14/vc_redist.x64.exe).

1. Check the [release notes](https://github.com/GilboyJohn/CoreCut/releases) for the version and publisher. Verify the installer against the release’s SHA-256 checksums. For a signed release, verify the publisher in **Properties → Digital Signatures → Details** before starting setup.
2. Run the setup executable for your version. For example, a 0.2.17 build uses **CoreCut-0.2.17-Windows-x64-Setup.exe**. Choose the suggested folder under `%LOCALAPPDATA%\Programs` or a new, writable folder on a local drive.
3. On **Bring your data with you**, choose **Copy my settings and portable projects** to import an earlier profile. Close the old editor first. Select its installation folder, which must contain CoreCut.exe and a portable folder. Setup looks for versions 0.2.14 through 0.2.16 under the usual per-user Programs and CoreCutUpdates locations. Use **Browse** for another location.
4. Setup adds a Start menu shortcut for this account. It can redirect a standard shortcut to the new installation and saves a copy under **portable → shortcut-backups** before replacing it. If the standard name is occupied by another application or a custom command, setup tries a versioned shortcut instead. Launching the editor on the last page is optional.

Migration copies settings, recent projects, templates and other data from the old **portable** folder. It verifies copied files and leaves the old folder intact. New factory resources take precedence on a name collision. Old programs, runtime libraries, scripts and shortcuts stay in the original folder. Linked folders or unreadable files stop the copy. Keep the old installation until you have checked your projects. Media and projects outside the portable folder stay at their original paths.

For [in-place updates](../UPDATES.md) use **Settings → General → Version** in a signed Windows edition. The separate portable launcher installs side by side.

To remove a copy, close the editor, back up the data you need and remove only its application folder and any shortcut that still points to it. Setup has no registry-based uninstaller.

## Build from a clean portable folder

First [build and package CoreCut](../../README.md#build-on-windows) on Windows. Use an unlaunched folder with `licenses/README.txt` and the matching plain-text redistribution notices in `licenses/`. Check the origin and license of each runtime DLL before distribution. The packaging script checks the inventory, file types and sound digests. It cannot establish the provenance of the inputs.

Download the original [NSIS 3.13 ZIP](https://sourceforge.net/projects/nsis/files/NSIS%203/3.13/nsis-3.13.zip/download). Keep it zipped. The script checks SHA-256 `ba63dffc4410ee89193e1cb5a41989991bd77c61068da17e3156d136b7b0b3d8` before unpacking the compiler into a temporary folder. The setup stub uses NSIS's zlib compression.

From the repository root, use Python 3.11 or later. Set the paths to match your build.

```powershell
$payload = 'C:\build\CoreCut'
$compiler = 'C:\build\nsis-3.13.zip'
$setup = 'C:\build\CoreCut-0.2.17-Windows-x64-Setup.exe'
$trial = Join-Path $env:TEMP ('CoreCut-test-' + [guid]::NewGuid())

python -B -m unittest discover -s studio -p test_setup.py -v
if ($LASTEXITCODE) { throw 'Setup tests failed' }
```

### Public release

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
python -B -m unittest windows.test_transfer windows.test_setup windows.test_sign test_update_windows test_package_windows
~~~
