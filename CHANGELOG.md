# CoreCut changes

## CoreCut Touch 0.1.0 preview

- Install the [web editor](https://gilboyjohn.github.io/CoreCut/) on phones, tablets or computers, or use the offline Android APK.
- Trim and split clips, add timed titles, import SRT, mix audio and export locally.
- The hosted app updates between sessions. New desktop profiles check GitHub on startup and choose preview settings for the available CPU and RAM.
- An optional [Windows update launcher](studio/UPDATES.md) verifies and installs stable portable packages side by side.

## First public source edition · 27 December 2026

The desktop engine reports version 0.2.14. Use the Git commit to identify the
exact source you built when reporting a problem.

- **Desktop editor.** A dark start screen, project browser, templates,
  preferences, media tools, clip controls and timeline. About and help link to
  CoreCut's source, license and support pages.
- **Studio library.** Rebuild the 50 transitions, 50 video effects and 153
  synthetic sounds with the [Python generators](studio).
- **Local projects.** CoreCut uses its own application directory, file
  identifiers and portable settings. There is no automatic project migration.
  Start a new project from your media and keep backups of older projects.
- **Downloads.** Optional models use the [pinned publisher files](models/manifest.toml).
  CoreCut has no shared account service or hosted sound catalog.
- **Contributions.** The repository includes issue forms, a pull request
  template, checks for the core and document crates, studio tests, language
  validation and model consistency checks.

### Scope

The documented desktop build is for Windows x64. This source edition includes
no signed installers or mobile app. Other platforms, optional model downloads
and hardware-specific codecs require separate testing. Some language entries
retain their English wording. See [Contributing](CONTRIBUTING.md) to help.
