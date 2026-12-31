# CoreCut for Windows privacy policy

CoreCut edits projects on your PC. You can edit and export without a CoreCut account. The Microsoft Store manages updates for its edition, which keeps settings and a recent-project list separate from standalone copies.

## Your projects and recordings

CoreCut reads the media you import and files referenced by your projects. A project can include names, paths, titles, captions, edits and links to original files. These can identify people or places. The editor uses this information to reopen, play, edit and export your work. Compatible local draft imports create a separate edit. Local preset discovery can also read supported title layouts in the current user's preset folder.

If you record narration, the editor uses your microphone. Manage microphone access for desktop apps in Windows privacy settings. Speech recognition processes the audio on your computer.

## Text to speech and saved voices

Text to speech can turn a script into audio on your PC. Optional speech models require downloads. Studio voice uses generative AI to read English text in a stock voice or a voice from a recording. Turning on **Use sample voice** lets you select a recording in the media bin. Use your own voice or obtain permission from the person recorded. Check the result before sharing it.

Saving a voice keeps an audio excerpt, name and any picture or description you provided in the local voice library. To delete a saved sample, open **Audio → Voices** and choose **Remove voice** for that entry. Removing a saved voice leaves your original recording, previously generated speech and exported videos in place. Those files may contain personal information.

## Storage and control

Your project folder and chosen export destination hold the files you save. The local profile can hold preferences, history, cached previews, effects, downloaded models and diagnostic files. Logs can include version, operating system, CPU, memory, file paths and errors. You can find the logs in Settings under About. CoreCut keeps these logs on the PC unless you choose to share them. Review them for private details first.

Windows account and folder permissions protect local files. Anyone who has access to those folders may be able to read them. A folder you choose in a synced drive may also be copied by that drive's provider. Use a private local folder for sensitive material.

Open Library to check a project's location. Removing its shortcut leaves the files on disk. Clear the preview cache in Settings or close the editor and use File Explorer to manage files you created. Keep backups of projects and all linked media outside app data before uninstalling. Removing the Store app may remove its local profile. It cannot delete copies you exported, shared or backed up elsewhere.

## Private network sharing

When you start Share & sync, people who have your invite and can reach your PC on the private network can receive a copy of the project and original linked files, including unused media in the bin. Review all files before starting. Invites contain a local network address and a temporary secret. Clipboard tools may retain a copied invite. Keep it private. Transfers use an encrypted direct connection. Follow can send later saved revisions during the session. Use **Stop** to revoke the invite. The sharing session also expires after one hour. Copies that recipients already received stay on their computers.

Windows Firewall or network settings may block incoming connections. You can decline a firewall prompt and continue editing locally. If you choose to allow the app for sharing, limit access to a trusted private network. Keep the firewall on and avoid opening a permanent port. Review exceptions in Windows Security under **Firewall & network protection**.

## Optional connections

Additional models and resources require downloads. The provider, for example GitHub, Hugging Face or a configured mirror, receives ordinary network request information such as your IP address and the file requested. Following a link to documentation or support opens the external site under its own privacy policy.

## Scripts and apps

Under **Settings → General → Automation**, the **Scripts and apps** switch is off by default. Turning it on starts the automation service and saves that preference. It can start again when you reopen the editor. The default address, `127.0.0.1`, limits access to this computer. Clients must supply an access token. A connected client can read and write files with your Windows account's permissions. External tools you connect may handle that data under their own policies.

This connection is unencrypted. Choosing a network address can let other computers reach the service. Anyone who can reach it and has the token could access your files. Keep the address local and the token private. **Apply** commits edits to the address, port or token. **Revert** discards pending edits. Changing the token alone leaves existing clients connected. Turn **Scripts and apps** off to stop the service and disconnect clients.

## Help

Ask general questions at [CoreCut Discussions](https://github.com/GilboyJohn/CoreCut/discussions). Report inappropriate output through Report a problem on Home. Public issues and discussions are visible to others. Omit personal data, recordings, private paths and access tokens. For security issues, use [private vulnerability reporting](https://github.com/GilboyJohn/CoreCut/security/advisories/new).
