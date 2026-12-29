# Sharing a CoreCut project

Use [Share & sync](../../../README.md#continue-editing-on-another-computer)
to get a separate editable copy on another desktop. One computer sends. Each
receiver chooses a single download or follows the sender's saves.

## What moves

- CoreCut saves the current project and sends the project settings, timeline
  and original linked media. Bin items can be included even when they are
  absent from the timeline. Media names, titles and other project content can
  contain personal information.
- The receiver links the edit to local files. For example, the first project
  might live in `CoreCut-a1b2c3/Revision-001-d4e5f6`, with its footage in
  `CoreCut-a1b2c3/Media`. The generated suffixes keep downloads separate.
  Keep these folders in place. Links point to the full local path.
- Following checks the latest saved state approximately every five seconds.
  Fast edits may arrive together. A new revision never reloads the timeline
  under your cursor. Use **Open latest** to switch when ready.
- The receiver keeps earlier revisions. Repeated polls for the same version
  skip the download. The next edit in the same session fetches only missing
  media. If a linked download is missing, Follow checks the current revision
  again and restores missing bytes without replacing modified local files.
  Every poll checks all media sizes and modification times. While idle, the
  sender verifies up to 16 MiB of media per poll, resuming where it stopped.
  Even a large replacement with unchanged size and time can trigger a revision
  without a timeline edit. A full pass takes several polls on large projects.
  If the replacement touched an already checked part of a file, detection
  can take another pass. Start a new share to recheck everything immediately.
  Local changes to shared footage can affect multiple local revisions,
  so edit a separate copy of the footage.
- Personal preferences, login data, project backups, caches and unrelated
  files are excluded. Install matching effects and fonts separately on each
  computer. External effect packages, models and fonts are not transferred.
  Projects with embedded font references, unsupported records or unavailable
  source files can be refused. Open and resave legacy projects first.

## Trust and limits

Only accept invites from people you trust. An invite contains a private
IPv4 address, a temporary TCP port and a random 32-byte secret. Treat it like
a password. Never paste it into public issues, logs or screenshots. Clipboard
managers may retain it. **Stop** revokes the current session. Make a new
invite if the old one was exposed.

The sender listens on one selected private or link-local IPv4 interface for
up to one hour. There is no discovery broadcast, relay or port forwarding.
Up to six connections can transfer at once. The peers use Snow's
`Noise_NNpsk0_25519_ChaChaPoly_BLAKE2s` implementation. Possession of the
invite grants read access. There are no individual accounts or per-person
revocation. The sender accepts requests only for the media announced for that
version. File names at the destination come from SHA-256 digests and
allowlisted media extensions. Size, header and digest checks do not establish
that a file is safe to decode.

Each transfer supports up to 4,096 media entries and 16 MiB of project data.
The media limit is 256 GiB per snapshot and per receiving session. CoreCut
checks for an additional 512 MiB of free space before downloading. It stores
complete revisions on disk until you remove them. Stop following before
cleaning up. Keep the shared Media folder if any revision still uses it.

## If a transfer stops

| Symptom | What to check |
| --- | --- |
| No address available | Connect to a private IPv4 network. For several adapters, select **Next address** until the address matches the network shared with the receiver. |
| Cannot reach the sender | Keep the project open on the sending computer. Check that the network permits connections between devices. Use trusted private networks and avoid exposing the port to the internet. |
| Cannot pair | Copy a fresh invite in full. An expired, changed or stopped session needs a new invite. |
| Media rejected | Relink missing files. Use ordinary local files and folders. Network drives, symlinks, Windows reparse points, playlists and SVG files are excluded. |
| Transfer interrupted | Earlier completed copies remain available. Restart the transfer with the active invite, or start a new share if it expired. A new receiving session uses a new folder. |
| Edits are missing | Save on the sender and wait for a new revision. Select **Open latest** on the receiver. For the reverse direction start a new share from the edited copy. |

## Local tests

Run from the `src` workspace. The tests use temporary folders, synthetic data
and loopback sockets. No desktop renderer or FFmpeg installation is required.

```sh
cargo test --locked -p corecut-sync --lib
cargo clippy --locked -p corecut-sync --all-targets --no-deps -- -D warnings
```

The two-receiver test exercises a single download alongside a follower,
independent local edits, media reuse, replacement footage and revocation.
The sender tests cover a replacement larger than 16 MiB with a preserved
timestamp, later files in a long list, a missing source and cancellation.
The interruption tests check cleanup and prevent opening an incomplete project.
