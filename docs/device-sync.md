# Devices & sync

This source preview connects the web and mobile editors directly. On Windows, **Share & sync → Sync files with a phone in your browser** opens the public companion URL with a fixed `#devices` fragment. That shortcut needs the updated editor published there. To try the unreleased code locally, run the [mobile editor](../mobile/README.md) on localhost and open `/#devices`. For separate devices use an HTTPS origin they both trust or a locally built Android app. Plain HTTP on a LAN address cannot provide all required browser APIs.

## Optional verified sign-in

Guest pairing works without credentials. To prepare a configured build, use a clean, isolated checkout.

1. Set up a public Native application on an Auth0 tenant with [Device Authorization](https://auth0.com/docs/get-started/authentication-and-authorization-flow/device-authorization-flow/call-your-api-using-the-device-authorization-flow) enabled. Universal Login must offer an email connection with email verification and the Google connection. Disable other connections if only those methods should appear. Never embed a tenant secret or service key in an app.
2. Configure [allowed origins and CORS](https://auth0.com/docs/get-started/applications/set-up-cors) for the exact intended editor origins, including `https://appassets.androidplatform.net` for Android. Verify CORS on the device-code, token and userinfo endpoints for each origin. Test with a non-production tenant before enabling the feature. A provider that blocks these direct requests cannot be used with this flow. Do not proxy them through the editor host.
3. Set the public tenant hostname and public Native client ID in the disposable build checkout. The following values are examples only.

```sh
python -I -B scripts/configure_device_login.py --domain example-test.us.auth0.com --client-id PublicDeviceClient001
python -I -B mobile/version.py --check
```

The script pins the same login origin in the browser policy, login client and Android request allowlist. Keep any additional host policy consistent with the build. The user follows a fixed provider link, enters the displayed code there and chooses email or Google. No password, token or device code belongs in an editor URL. The editor checks verified email at the provider. It keeps the resulting profile only for the session, at most eight hours. Signing out ends pairing. Provider logout and account deletion are separate provider actions. Before enabling account creation for distribution, verify provider deletion and recovery flows, the privacy notice and store disclosures. No live provider is configured in this checkout.

## How to verify a transfer

Use [the two-screen walkthrough](../mobile/README.md#direct-device-sync). Do not send invitations via a cloud clipboard or public messaging service. The [WebRTC data channel](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Using_data_channels) uses a data-only connection with no configured ICE servers, signaling broker or relay. Only LAN host candidates or local mDNS names are exchanged. Sign-in does not discover devices or authorize transfers by itself. The account comparison helps prevent pairing two different signed-in sessions by mistake. It is not remote proof of account ownership. Trust depends on comparing both screens and confirming the connection.

* The source device sends one approved project with its full referenced media, or one selected file. The receiver must approve the first copy. Further project updates can be accepted for that source and connection only. The receiver assigns its own project IDs and checks revision changes transactionally. A conflicting local change stops updates. Nothing deletes a receiver’s draft remotely.
* Have both screens ready before creating an invitation. For a PC and Android, try starting on the computer. If the connection times out while you exchange the codes, start again with a fresh invitation.
* A browser or app restart ends the pairing. A new pairing creates new local copies. This is one-directional per selected project. It does not merge two timelines. For a native Windows project, exchange rendered media or use the existing native computer-to-computer feature.
* The sender checks the revision chosen in the list or committed by this editor. If another tab changes that version before the transfer, review the updated list and send again. Turning Auto-sync off stops future saves. Disconnect to stop an outstanding offer. An edit already committed on the other device remains saved.
* The editor downloads static files normally. No request to the editor host carries pairing codes, account data, file contents or project metadata from sync. Only a configured sign-in sends authentication requests to the provider. Review [privacy](../mobile/PRIVACY.md) before testing.

## Local checks

Run from the repository root with Node 24 and Playwright Core available. Set `CHROME` to an installed Chromium executable. The browser test uses independent storage contexts and intercepts all app HTTP requests. The fixtures include no live credentials.

```sh
node --test mobile/tests/device-sync.test.mjs
node mobile/tests/device-sync.cjs
```

Use `BOTH_COMPACT=1` for two compact windows. On a private network `SYNC_WIFI_HINT=1` exercises the optional manual IPv4 field using the local test machine’s private address. Check physical devices separately, including permissions, offline pairing, loss of Wi-Fi and save to Downloads. Browser tests do not cover mobile OS suspension or native WebView networking.
