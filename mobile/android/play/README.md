# CoreCut Mobile for Google Play

An optional Android build uses [Google Play flexible updates](https://developer.android.com/guide/playcore/in-app-updates/kotlin-java). It keeps the same editor, package and draft storage as CoreCut Mobile. This directory prepares unsigned artifacts locally. It does not publish an app or imply a live Play listing.

## Check for updates

In a Play installation, open **Me → Settings → Updates**. Tap **Check for updates**. If Play offers a flexible update, tap **Update with Google Play** and review the Play prompt. You can keep editing during the download. Return to Home after saving, then choose **Restart now** or **Later**. If flexible updates are unavailable, use **Open Google Play**.

<p align="center">
  <a href="assets/play-available.png"><img src="assets/play-available.png" width="280" alt="CoreCut offers Update with Google Play and Later for version 0.1.20"></a>
  <a href="assets/play-restart.png"><img src="assets/play-restart.png" width="280" alt="After download, a Home screen prompt offers Restart now and Later"></a><br>
  <sub>Staged editor in Chromium with simulated Play messages. The left screen offers a download. The right screen lets you postpone restarting.</sub>
</p>

### How this build differs

- The [preparation script](prepare.py) copies only approved shared Android classes into a new Gradle project, substitutes a Play-only update coordinator and replaces the update settings and destination. The existing [direct APK build](../build.py) stays independent.
- The Play build checks availability and in-progress downloads through the Play Store when the editor resumes. Google Play controls account eligibility, tracks, automatic updates, connections and installation. In-app checks do not grant installation permission or start an unattended restart. The app never downloads APKs or reads a GitHub update feed in this variant.
- The editor contacts Play through its native API. The updater passes no drafts, account credentials or media to Play. Google describes collecting device metadata, app version and the installed module and asset pack list to check availability and size. Review [Google’s in-app update data safety guidance](https://developer.android.com/guide/playcore/in-app-updates#data-safety) and the final dependency inventory before preparing store disclosures. The existing opt-in issue-report link still opens GitHub.
- A restart requires an explicit tap, a fresh native challenge and an idle editor with no open draft, export or file picker. Leaving the dialog invalidates the request. On resume the coordinator refreshes the Play state and listens for download progress.

## Prepare and inspect an unsigned build

Use Python 3.11+, Gradle 8.10.1, a compatible JDK and Android SDK Platform 34 with Build Tools 34.0.0. Tested with JDK 22. The project targets Android API 36 and supports API 29 and above. The Gradle template pins Android Gradle Plugin 8.6.1 and `com.google.android.play:app-update:2.1.0`. Use it only under the [Play Core SDK terms](https://developer.android.com/guide/playcore#playcore-terms). The first build resolves libraries from Google Maven and Maven Central.

Set `JAVA_HOME` and `ANDROID_HOME` to those installations. From the repository root, choose a new, private folder outside the checkout. Use an environment without signing credentials. The generated project limits Gradle to one worker and a 512 MiB JVM heap.

```powershell
$stage = Join-Path $env:TEMP ("corecut-play-" + [guid]::NewGuid())
python -I -B mobile/android/play/prepare.py --out "$stage"
if ($LASTEXITCODE -ne 0) { throw "Preparation failed" }
gradle -p "$stage" --no-daemon --max-workers=1 --console=plain assembleRelease bundleRelease
if ($LASTEXITCODE -ne 0) { throw "Play build failed" }
python -I -B mobile/android/play/verify.py --project "$stage" --sdk "$env:ANDROID_HOME"
```

Look under `$stage/build/outputs/apk/release/` for the unsigned APK and `$stage/build/outputs/bundle/release/` for the unsigned Android App Bundle. Do not distribute these development artifacts. The verifier prints the package, version, asset counts and measured SHA-256 digests. It checks both sets of editor assets, Play runtime methods and excluded direct installation code. It also inspects the compiled APK manifest and checks for unexpected permissions, services and receivers. Recreate the staging folder from source after every change.

## Test the editor with simulated Play messages

Use the [mobile test environment](../../README.md#tests-and-android-builds) with `playwright-core` available to Node and `CHROME` pointing to Chromium or Chrome. Run this after preparation. The final directory argument is optional and stores screenshots.

```powershell
node mobile/android/play/test-ui.cjs "$stage" "$stage"
```

Expect a pass for the update settings, retry, download progress, editing, safe restart and cancellation. The test intercepts requests locally. It checks the actual staged UI with a synthetic native port. It cannot establish Play eligibility, the native consent flow or installation.

## Before any authorized store test

Review release licensing, SDK disclosures, signing continuity, store policy and the final bundle separately. Preserve the application ID `io.github.gilboyjohn.corecut.touch` and the existing app signing certificate for upgrade compatibility. Coordinate version codes across channels. Never put keys or upload credentials in this module.

Follow [Google’s test instructions](https://developer.android.com/guide/playcore/in-app-updates/test) with an eligible account and an earlier Play installation. Check cancellation, download progress while editing, interruption, reopen, a higher version code, restart after saving and retained drafts on real hardware. Keep any upload, Play testing track, signing and rollout under separate release approval.
