# Sign a Windows release

For a [Microsoft Store MSIX preview](STORE.md), use the separate Store build.
Microsoft handles the package signature after certification. The Windows
executable and installer distributed on GitHub have their own signing requirements.

For **Windows 0.2.21 only**, follow the [manual packaging and checksum checks](README.md#manual-unsigned-0221-release) for the unsigned distribution. Users can download setup directly and must start it manually. Automatic installation and updater launch still require a trusted signature. Development packages remain private. The instructions below apply to signed releases.

Windows shows the identity on a trusted code signing certificate. The name in a version resource or a GitHub profile does not establish that identity. Review the [Microsoft signing guidance](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/code-signing-for-smart-app-control) and the [SignTool reference](https://learn.microsoft.com/en-us/windows/win32/seccrypto/signtool).

Use a clean Windows build host with a publicly trusted Authenticode certificate, the Windows SDK and Python 3.11 or later. Confirm the full subject and thumbprint against the issuing provider's records. Confirm the intended release source and the exact inputs before authorizing a signing request. A successful check on a PC with private trust roots alone is insufficient for public distribution.

## Sign the editor first

Run from the repository root. The helper uses the current user's Personal certificate store. It checks the certificate's purpose, private key availability, lifetime and chain. A connected hardware token may require approval in its own prompt. Never pass a PIN, private key or certificate password on the command line.

```powershell
Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert |
  Select-Object Subject, Thumbprint, NotAfter, HasPrivateKey
```

Start with the reviewed compiler output. Use a fresh work folder. The script signs a copy, requests a SHA-256 timestamp from DigiCert and verifies the result. SignTool uses the thumbprint to find the certificate. Both the file digest and timestamp digest use SHA-256.

```powershell
$publisher = Read-Host 'Full certificate subject'
$thumb = Read-Host 'Certificate thumbprint'
$engine = 'C:\build\target\app\corecut.exe'
$signed = 'C:\build\signed'
New-Item -ItemType Directory -Path $signed -ErrorAction Stop
python -I -B studio/windows/sign.py --input $engine --output "$signed\CoreCut.exe" --thumbprint $thumb --publisher $publisher
if ($LASTEXITCODE) { throw 'Editor signing failed' }
```

Use `$signed\CoreCut.exe` as the `--engine` input to [portable packaging](../../README.md#build-on-windows). Archive the resulting clean folder under `CoreCut/`. Use that same folder as `$payload` in the [public setup build](README.md#public-release). Keep the compiled installer outside the portable folder.

## Sign the installer last

Use the `$setup`, `$trial` and `$payload` paths from the setup guide. The installer acquires its own signature after the signed editor has been embedded.

```powershell
$final = Join-Path $signed (Split-Path -Leaf $setup)
python -I -B studio/windows/sign.py --input $setup --output $final --thumbprint $thumb --publisher $publisher
if ($LASTEXITCODE) { throw 'Setup signing failed' }
python -I -B studio/windows/setup.py verify --payload $payload --installer $final --destination $trial --publisher $publisher
if ($LASTEXITCODE) { throw 'Installation test failed' }
python -I -B studio/windows/setup.py verify-signatures --payload $payload --installer $final --publisher $publisher
if ($LASTEXITCODE) { throw 'Publisher check failed' }
Get-FileHash -Algorithm SHA256 -LiteralPath $final, "$payload\CoreCut.exe"
```

A cloud signing service can perform the two signing operations in the same order. Always run the final checks on Windows. Verify the publisher in file properties on a clean Windows installation, compare the portable and installed editors byte for byte and produce checksums from the final assets. Do not publish a development setup or replace signed files after verification.
