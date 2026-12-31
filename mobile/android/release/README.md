# Signed Android updates

CoreCut's direct Android build checks the publisher, package, version and APK digest before it offers an update. A maintainer signs one small file on the release machine. Anyone with the matching source tag, public APK and update file can verify it offline.

## Test without release credentials

Run these commands from the repository root with Python 3.11+, JDK 21 or later, Android SDK Build Tools 36.0.0 and an installed Android platform. Point `ANDROID_HOME` and `JAVA_HOME` at those installations. The examples use PowerShell.

```powershell
python -I -B mobile/android/release/test_feed.py --sdk "$env:ANDROID_HOME" --jdk "$env:JAVA_HOME" -v
```

Expect six passing tests. They create disposable RSA and EC keys and resource-only APKs. Only a temporary copy of the signer trusts their certificates. The suite exercises both channels, Unicode notes, the production pin's refusal of a fixture, unsigned or altered files, publisher and package mismatches, invalid versions and tampered metadata. It makes no network requests.

## Create the release file

1. Check out the reviewed release revision. Match the [Android manifest](../AndroidManifest.xml) to the release tag. For `touch-v0.1.20`, use `0.1.20` and version code `21`. Reserve increasing codes across both channels.
2. Follow the [Android build guide](../../README.md#tests-and-android-builds) and sign the APK with the existing `touch` alias. Keep the PKCS12 file and all build outputs outside the repository. Use a new staging folder for each release. Review and test the final APK before signing its update.
3. In the local signing session set `$keyPath` to the private keystore path. Supply `CORECUT_STORE_PASS` through a private process environment. Keep the passphrase out of commands, logs, source files and GitHub. Set `$stage` to the folder containing the signed APK.
4. Supply the reviewed public notes as plain text. Use up to 800 UTF-16 units, with line feeds for new lines. Omit URLs and control characters.

```powershell
$apk = Join-Path $stage 'CoreCut-Mobile-0.1.20-Android.apk'
try {
    python -I -B mobile/android/release/feed.py sign --sdk "$env:ANDROID_HOME" --jdk "$env:JAVA_HOME" --apk "$apk" --key "$keyPath" --notes "Check for updates from Settings."
    if ($LASTEXITCODE -ne 0) { throw "Signing failed" }
} finally {
    Remove-Item -LiteralPath Env:CORECUT_STORE_PASS -ErrorAction SilentlyContinue
}
```

The command creates `mobile-update.json` beside the APK. It refuses to overwrite an existing file. For a separate beta release, pass `--channel beta` to both commands. Use a numeric version and a `touch-v` tag for either channel.

## Verify a local or downloaded release

Check out the source at the same tag and put its two public files in a fresh folder. Set `$stage` to that folder. Verification requires no private credentials.

```powershell
$apk = Join-Path $stage 'CoreCut-Mobile-0.1.20-Android.apk'
python -I -B mobile/android/release/feed.py verify --sdk "$env:ANDROID_HOME" --jdk "$env:JAVA_HOME" --apk "$apk"
if ($LASTEXITCODE -ne 0) { throw "Verification failed" }
```

Expect `Verified mobile-update.json for touch-v0.1.20 (code 21,` followed by the measured size and SHA-256. Compare that digest with the release checksums.

The verifier uses the Android SDK's `apksigner.jar` to verify the APK and pin its single signing certificate. It checks the compiled package and version with `aapt`, rebuilds the signed payload and verifies the signature with that certificate. It independently compares the entire envelope with the expected bytes. A failure stops the release.

## Publish through the existing release process

Include the final APK and exactly one signed envelope in the release, alongside the usual sources, offline archive and checksums. Include the envelope in the checksums. Attach everything before publishing the release. Use the matching Pages location only after the public downloads verify.

| Channel | Release asset | Pages copy |
| --- | --- | --- |
| Preview | `mobile-update.json` | `/CoreCut/updates/mobile-update.json` |
| Beta | `beta-update.json` | `/CoreCut/updates/beta-update.json` |

The [read-only release workflow](../../../.github/workflows/mobile-update.yml) checks the public files on publication. It uses anonymous downloads and has no signing credentials or deployment step. Check its result on GitHub. For a local repeat, download the two release assets into a clean folder and run the verification command above. Compare the live Pages file byte-for-byte with the verified envelope and test the upgrade on an earlier compatible installation. Keep the previous working Pages file in place if verification fails. Preserve unrelated site and editor files.

## File format

The ASCII envelope has exactly two fields, `payload` and `signature`. Both use standard padded Base64. Sign the decoded UTF-8 payload bytes with SHA256withRSA or SHA256withECDSA according to the APK key. The compact JSON payload contains, in order, `schema` (1), `package` (`io.github.gilboyjohn.corecut.touch`), `version`, `code`, `size`, `sha256`, `channel` and `notes`. The APK limit is 512 MiB and the envelope limit is 16 KiB. The Android client constructs the GitHub download URL from the numeric version. An update file cannot supply a download address.
