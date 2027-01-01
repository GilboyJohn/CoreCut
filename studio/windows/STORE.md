# Prepare the Windows Store package

The [Microsoft Store edition](https://apps.microsoft.com/detail/9npntb7nlzzc) receives updates through the Store. GitHub downloads require manual installation.
[Microsoft signs an MSIX after Store certification](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options).
That signature applies to the Store package only. Keep the GitHub installer and portable release on their
[existing signing path](SIGNING.md).

## What changes in the Store build

- **Updates** are managed in Microsoft Store → Library. CoreCut skips its startup release check
  and blocks both downloading and launching the standalone installer.
- **User files** go to a separate local profile. The editor copies missing factory effects, previews
  and the English caption model on first use. The WAV library stays in the package until a sound is
  selected, when the editor saves a stable copy for the project.
- **Migration** is manual. Open a project folder or import a compatible draft. Back up projects and
  linked media outside app data before uninstalling either copy. Keep the original installation
  until the new copy can reopen the project and find its files. Uninstalling an MSIX can remove its profile.

## Build a private preview without an account

Use a Windows x64 machine with AVX2, Python 3.12 or newer and the Windows SDK.
Start with the [Windows build environment](../../README.md#build-on-windows).
Follow the [factory payload steps](README.md) with the reviewed licenses and all 276 cards.
Keep the unlaunched folder outside the checkout. Never use an installed editor or a personal profile.
The package uses Windows 10 build 19041 or later and the x64 Microsoft.VCLibs.140.00.UWPDesktop framework.

From the repository root, set `$work` to a fresh, private build directory outside the checkout.
This example expects the unlaunched payload in `$work\CoreCut`. Use the installed SDK path on your machine.

```powershell
$payload = Join-Path $work 'CoreCut'
$inventory = Join-Path $work 'payload.json'
$sdk = 'C:\Program Files (x86)\Windows Kits\10\bin\10.0.22621.0\x64'
$tool = Join-Path $sdk 'MakeAppx.exe'
$env:CARGO_PROFILE_APP_LTO = 'off'
Push-Location src
try {
    cargo build --locked --profile app -p corecut --bin corecut --features microsoft-store
    if ($LASTEXITCODE) { throw 'Store build failed' }
    $target = (cargo metadata --no-deps --format-version 1 | ConvertFrom-Json).target_directory
    $engine = Join-Path $target 'app\corecut.exe'
} finally { Pop-Location }
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $engine).Hash
```

Keep a separate build target for this variant when preparing both channels.
If the reviewed build already has a JSON inventory of relative paths and SHA-256 values, use it directly.
Otherwise record one before staging, compare the DLLs, model, assets, source and license notices with the
reviewed inputs, and keep the inventory private. Hashing the same untrusted files twice cannot establish origin.

```powershell
python -I -B -c 'import json,sys,pathlib;sys.path.insert(0,"studio");from windows import setup; files=setup.manifest(pathlib.Path(sys.argv[1]),require_captions=True);json.dump(files,open(sys.argv[2],"x"),indent=2,sort_keys=True)' $payload $inventory
if ($LASTEXITCODE) { throw 'Inventory failed' }
```

Run the packaging tests and create the preview. The packager checks the Microsoft SDK signature, rejects the
standalone executable and stale input hashes, and reads back every file after SDK validation. It stages
factory files separately and omits the manual installer instructions.

```powershell
python -B -m unittest discover -s studio -p test_msix.py
if ($LASTEXITCODE) { throw 'MSIX checks failed' }
$inputs = @('--payload', $payload, '--inventory', $inventory, '--engine', $engine,
            '--engine-sha256', $hash, '--makeappx', $tool)
$preview = Join-Path $work 'CoreCut-private.msix'
python -I -B studio/windows/msix.py @inputs --preview --output $preview
if ($LASTEXITCODE) { throw 'Packaging failed' }
```

Expected output for the complete 0.2.22 test payload, followed by the package's SHA-256 and filename.

```text
Private preview | unsigned | Windows x64 | 1.2.22.0
Verified 2,549 application files and 2 SDK records
```

Use a new output folder for an unpacked smoke test.

```powershell
$unpacked = Join-Path $work 'unpacked'
& $tool unpack /p $preview /d $unpacked /no
if ($LASTEXITCODE) { throw 'Unpack failed' }
& (Join-Path $unpacked 'CoreCut.exe') --version
```

Expect `corecut 0.2.22`. The package number uses the application major version plus one, then the minor
and patch versions and a final zero reserved for the Store. The app keeps its own version.
The test identity is local only. Never submit or distribute a preview, install its certificate or turn off Windows protections.

## Prepare the real candidate

1. The owner completes [individual registration](https://storedeveloper.microsoft.com/) and Microsoft's
   identity verification. Check the [free registration terms](https://learn.microsoft.com/en-us/windows/apps/publish/whats-new-individual-developer)
   for the selected market and account type. Reserve the product name in Partner Center.
2. Use four public strings in `$work\identity.json`. Copy `Name`, `Publisher` and `PublisherDisplayName`
   exactly from **Product identity**. Set `DisplayName` to the reserved app name. Do not include account,
   password, token, tenant, payment or verification data.
3. Rebuild both inputs at the reviewed, clean commit. Verify that this exact revision and corresponding
   dependency sources will be publicly available before release. Check the inventory and record the new engine hash.
   Check package version ordering against previous Partner Center submissions.
4. Build a separate unsigned candidate. This command only writes a package on disk.

```powershell
$commit = git rev-parse HEAD
python -I -B studio/windows/msix.py @inputs --identity "$work\identity.json" --source-commit $commit --output "$work\CoreCut-candidate.msix"
if ($LASTEXITCODE) { throw 'Store candidate failed' }
```

## Before submitting

- Review the [Store checklist](https://learn.microsoft.com/en-us/windows/apps/publish/store-readiness-checklist)
  and [Store policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies).
  Provide an accessible privacy policy URL, full license and matching source links, accurate screenshots,
  support contacts and x64/AVX2 requirements. Review redistribution terms for the exact dependency set.
- Explain `runFullTrust` during certification. CoreCut is a native desktop editor. It needs Win32 access to
  open user-selected local media, use native codecs and GPU rendering, run export workers and save projects.
  No administrator rights are requested.
- Run Windows App Certification Kit and test a legitimately signed installation in an isolated environment.
  Check cold start, project and media access, offline captions, editing and export, Store update with retained data,
  standalone coexistence and uninstall. An unpacked launch cannot check MSIX virtualization, registration or updates.
- Complete project review and release checks before any upload. Only after certification and an actual
  Store installation can the package signature, publisher, update path and listing be verified.
