# CoreCut Touch privacy policy

Effective 27 December 2026 for the Touch 0.1.2 preview.

- **Editing.** CoreCut Touch reads the media and captions you select. The app uses local browser storage (IndexedDB) for copies of the media, edits, thumbnails, project names and timestamps. Local storage remembers the preview quality. Projects have no account or cloud sync.
- **Security.** Drafts are stored without additional app-level encryption. Anyone using the same unlocked profile may be able to open them. Browser storage is scoped to an origin, so other pages on the same GitHub Pages origin can access it. For confidential media, use an isolated local origin or the offline Android package on a private device.
- **Updates.** The hosted editor checks for new files on startup, when you return to the editor and when you reconnect. If you choose **Update now** with a project open, the editor briefly keeps its local ID and playhead position in session storage to reopen it after reloading.
- **Network.** The hosted version requests app files from GitHub Pages. The Android package requests no Internet permission. Choosing **View Touch releases on GitHub** asks Android to open a fixed public link outside the editor. See [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). The application sends no selected media, edits or draft names to a server. It has no analytics, ad SDK or sign-in.
- **Exports.** The Android app writes completed exports under Downloads/CoreCut. In a browser you choose where to save or share. Files shared with another service are subject to that service’s policies.
- **Retention.** Use the menu beside a project to remove its draft. Clearing app or browser storage removes all local drafts and settings. System backups, your original files and exported copies are separate. Your browser can remove drafts under storage pressure.
- **Contact.** Use the [project support channels](../README.md#contributing) for general questions and [private security reporting](../SECURITY.md) for sensitive issues. Do not post personal media in a public issue.
