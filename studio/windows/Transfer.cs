// SPDX-License-Identifier: AGPL-3.0-or-later
// Offline, per-user setup helper. No elevation or security policy changes.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

internal static class Transfer
{
    private static readonly StringComparer Paths = StringComparer.OrdinalIgnoreCase;
    private static readonly HashSet<string> Programs = new HashSet<string>(Paths) {
        ".exe", ".dll", ".com", ".sys", ".scr", ".msi", ".ps1", ".psm1", ".cmd",
        ".bat", ".vbs", ".vbe", ".lnk", ".hta", ".js", ".jse", ".wsf", ".url"
    };

    private static void RejectLink(string path)
    {
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Linked paths cannot be migrated.");
    }

    private static string DirectoryPath(string path)
    {
        if (!Regex.IsMatch(path, @"^[a-zA-Z]:\\[^:]+$"))
            throw new IOException("Choose a local directory.");
        string full = Path.GetFullPath(path).TrimEnd('\\');
        if (full.Length <= 3 || !Paths.Equals(path.TrimEnd('\\'), full))
            throw new IOException("Invalid directory.");
        DriveType drive = new DriveInfo(full.Substring(0, 3)).DriveType;
        if (drive != DriveType.Fixed && drive != DriveType.Removable)
            throw new IOException("Choose a local drive.");
        for (DirectoryInfo dir = new DirectoryInfo(full); dir != null; dir = dir.Parent)
        {
            RejectLink(dir.FullName);
            if (!dir.Exists) throw new IOException("Expected a directory.");
        }
        return full;
    }

    private static string ApplicationFolder(string path)
    {
        string folder = DirectoryPath(path);
        string exe = Path.Combine(folder, "CoreCut.exe");
        RejectLink(exe);
        if (!File.Exists(exe)) throw new IOException("Expected a CoreCut installation.");
        DirectoryPath(Path.Combine(folder, "portable"));
        return folder;
    }

    private static void RequireClosed(string folder)
    {
        string editor = Path.Combine(folder, "CoreCut.exe");
        foreach (Process process in Process.GetProcessesByName("CoreCut"))
            using (process)
                if (!process.HasExited && Paths.Equals(process.MainModule.FileName, editor))
                    throw new IOException("Close the previous editor first.");
    }

    private static void CopyFile(string source, string target)
    {
        // Keep the source read-only and prevent writers throughout the copy.
        using (var original = File.Open(source, FileMode.Open, FileAccess.Read, FileShare.Read))
        using (var copy = File.Open(target, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None))
        using (var sha = SHA256.Create())
        {
            original.CopyTo(copy);
            copy.Flush();
            original.Position = copy.Position = 0;
            if (!Convert.ToBase64String(sha.ComputeHash(original)).Equals(
                    Convert.ToBase64String(sha.ComputeHash(copy))))
                throw new IOException("Copied file failed verification.");
        }
    }

    internal static void CopyProfile(string previous, string destination)
    {
        string oldFolder = ApplicationFolder(previous);
        string newFolder = ApplicationFolder(destination);
        if ((oldFolder + "\\").StartsWith(newFolder + "\\", StringComparison.OrdinalIgnoreCase)
            || (newFolder + "\\").StartsWith(oldFolder + "\\", StringComparison.OrdinalIgnoreCase))
            throw new IOException("Choose separate installation folders.");
        RequireClosed(oldFolder);
        string source = Path.Combine(oldFolder, "portable");
        string target = Path.Combine(newFolder, "portable");
        var pending = new Stack<string>();
        pending.Push(source);
        while (pending.Count > 0)
        {
            string parent = DirectoryPath(pending.Pop());
            string output = DirectoryPath(target + parent.Substring(source.Length));
            foreach (string entry in Directory.EnumerateFileSystemEntries(parent))
            {
                RejectLink(entry);
                string dest = Path.Combine(output, Path.GetFileName(entry));
                if (File.Exists(dest) || Directory.Exists(dest))
                {
                    RejectLink(dest);
                    if (Directory.Exists(dest) != Directory.Exists(entry))
                        throw new IOException("File and folder names conflict.");
                }
                if (Directory.Exists(entry))
                {
                    Directory.CreateDirectory(dest);
                    pending.Push(entry);
                }
                else if (!File.Exists(dest) && !Programs.Contains(Path.GetExtension(entry)))
                {
                    // Existing factory resources always take precedence.
                    CopyFile(entry, dest);
                }
            }
        }
        RequireClosed(oldFolder);
    }

    // Setup detection is about installation identity, not publisher trust.
    // Read version resources without launching any installed program.
    private const string Marker = ".corecut-installed";
    private static readonly Version FirstSetup = new Version(0, 2, 14);
    private static readonly Version FirstMarker = new Version(0, 2, 17);
    private static readonly UnicodeEncoding Encoding = new UnicodeEncoding(false, false, true);
    private static readonly HashSet<string> PackageNames = new HashSet<string>(Paths) {
        "CoreCut.exe", Marker, "portable", "licenses", "LICENSE", "NOTICE.md",
        "THIRD_PARTY_NOTICES.md", "FFmpeg-LICENSE.txt", "README.txt",
        "onnxruntime.dll", "onnxruntime_providers_shared.dll", "avcodec-62.dll",
        "avdevice-62.dll", "avfilter-11.dll", "avformat-62.dll", "avutil-60.dll",
        "swresample-6.dll", "swscale-9.dll"
    };

    private static Version Release(string value)
    {
        Version version;
        if (!Version.TryParse(value, out version) || version.Build < 0
            || version.Revision >= 0 || version.ToString() != value)
            throw new IOException("Expected a release version.");
        return version;
    }

    private static Version EditorVersion(string folder)
    {
        ApplicationFolder(folder);
        foreach (string name in new[] { "onnxruntime.dll", "onnxruntime_providers_shared.dll" })
        {
            string file = Path.Combine(folder, name);
            RejectLink(file);
            if (!File.Exists(file)) throw new IOException("Missing runtime.");
        }
        var info = FileVersionInfo.GetVersionInfo(Path.Combine(folder, "CoreCut.exe"));
        if (info.ProductName != "CoreCut"
            || (!String.IsNullOrEmpty(info.OriginalFilename) && !Paths.Equals(info.OriginalFilename, "CoreCut.exe")))
            throw new IOException("Unexpected application.");
        return Release(info.ProductVersion);
    }

    private static void CheckMarker(string folder)
    {
        string path = Path.Combine(folder, Marker);
        RejectLink(path);
        if (new FileInfo(path).Length != folder.Length * 2
            || !Paths.Equals(Encoding.GetString(File.ReadAllBytes(path)), folder))
            throw new IOException("Setup marker does not match this folder.");
    }

    private static bool Installed(string folder, Version prior, string local)
    {
        // A pre-marker portable copy is indistinguishable from setup outside
        // the historical versioned Programs location. Offer only a data copy.
        if (prior < FirstMarker && !File.Exists(Path.Combine(folder, Marker)))
            return Paths.Equals(folder, Path.Combine(local, "Programs", "CoreCut " + prior));
        try { CheckMarker(folder); return true; }
        catch (FileNotFoundException) { return false; }
    }

    private static void CheckRoot(string folder)
    {
        // Never move a user's loose files or projects out of their paths.
        foreach (string entry in Directory.EnumerateFileSystemEntries(folder))
        {
            RejectLink(entry);
            string name = Path.GetFileName(entry);
            if (!PackageNames.Contains(name)
                || Directory.Exists(entry) != (Paths.Equals(name, "portable") || Paths.Equals(name, "licenses")))
                throw new IOException("Unexpected items in the application folder.");
        }
    }

    private static string[] Entries(string parent, string pattern, bool links)
    {
        try
        {
            parent = DirectoryPath(parent);
            return links ? Directory.GetFiles(parent, pattern) : Directory.GetDirectories(parent, pattern);
        }
        catch (IOException) { return new string[0]; }
        catch (UnauthorizedAccessException) { return new string[0]; }
    }

    // Prefer a recognized installation over a side-by-side archive. Among
    // installations, compare actual executable versions, keeping a Start
    // menu target first on ties (including a custom install location).
    internal static int Detect(string local, string menu, string release, string output)
    {
        var candidates = new List<string>();
        foreach (string link in Entries(menu, "CoreCut*.lnk", true))
        {
            if (!Regex.IsMatch(Path.GetFileName(link), @"^CoreCut( \d+\.\d+\.\d+)?\.lnk$",
                               RegexOptions.IgnoreCase)) continue;
            try
            {
                RejectLink(link);
                dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
                dynamic item = shell.CreateShortcut(link);
                string target = item.TargetPath;
                if (String.IsNullOrEmpty(item.Arguments)
                    && Paths.Equals(Path.GetFileName(target), "CoreCut.exe"))
                    candidates.Add(Path.GetDirectoryName(target));
            }
            catch (Exception) { /* A broken shortcut must not hide a normal install. */ }
        }
        candidates.AddRange(Entries(Path.Combine(local, "Programs"), "CoreCut*", false));
        candidates.AddRange(Entries(Path.Combine(local, "CoreCutUpdates"), "v*", false));
        string chosen = null;
        Version best = null, current = Release(release);
        bool replace = false;
        foreach (string folder in candidates)
        {
            try
            {
                if (Regex.IsMatch(Path.GetFileName(folder), @"^CoreCut-(backup|stage|new)-",
                                  RegexOptions.IgnoreCase))
                    continue;
                Version prior = EditorVersion(folder);
                if (prior < FirstSetup || prior >= current) continue;
                bool installed = Installed(folder, prior, local);
                if (installed)
                {
                    try { CheckRoot(folder); }
                    catch (IOException) { installed = false; }
                }
                if (best != null && (replace && !installed || replace == installed && prior <= best))
                    continue;
                chosen = folder;
                best = prior;
                replace = installed;
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (ArgumentException) { }
            catch (NotSupportedException) { }
            catch (System.ComponentModel.Win32Exception) { }
        }
        if (chosen == null) return 2;
        WriteChoice(output, best, chosen);
        return replace ? 0 : 3;
    }

    private static void WriteChoice(string output, Version version, string folder)
    {
        // A private, single-use UTF-16 file. Do not truncate existing files.
        byte[] data = Encoding.GetBytes(version + "\r\n" + folder);
        using (var file = new FileStream(output, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            file.Write(data, 0, data.Length);
    }

    private static Version CheckUpgrade(string original, Version current, string local)
    {
        Version prior = EditorVersion(original);
        if (prior < FirstSetup || prior >= current || !Installed(original, prior, local))
            throw new IOException("Expected an earlier installation.");
        CheckRoot(original);
        RequireClosed(original);
        return prior;
    }

    internal static void Prepare(string original, string release, string local, string output)
    {
        Version prior = CheckUpgrade(original, Release(release), local);
        string sibling = Path.Combine(Path.GetDirectoryName(original),
            "CoreCut-stage-" + Guid.NewGuid().ToString("N").Substring(0, 12));
        WriteChoice(output, prior, sibling);
    }

    // Move entire siblings, never merge program files into a live install.
    // The backup is never overwritten or deleted, even if rollback is blocked.
    internal static void SwitchFolders(string original, string staged, string backup,
                                       Action<string> validate)
    {
        if (File.Exists(backup) || Directory.Exists(backup))
            throw new IOException("Backup location already in use.");
        Directory.Move(original, backup);
        try
        {
            Directory.Move(staged, original);
            try { validate(original); }
            catch { Directory.Move(original, staged); throw; }
        }
        catch { Directory.Move(backup, original); throw; }
    }

    internal static void Upgrade(string original, string staged, string release,
                                 string expected, string local)
    {
        Version current = Release(release);
        Version prior = CheckUpgrade(original, current, local);
        if (prior != Release(expected)
            || !Paths.Equals(Path.GetDirectoryName(original), Path.GetDirectoryName(staged))
            || !Regex.IsMatch(Path.GetFileName(staged), @"^CoreCut-stage-[0-9a-f]{12}$")
            || EditorVersion(staged) != current)
            throw new IOException("Unexpected setup staging folder or version.");
        CheckRoot(staged);
        CheckMarker(staged);
        CopyProfile(original, staged);
        // Replace only our freshly written staging marker. Never truncate a
        // file that could be linked to the old installation.
        string marker = Path.Combine(staged, Marker);
        string temp = Path.Combine(staged, Guid.NewGuid().ToString("N") + ".tmp");
        byte[] bytes = Encoding.GetBytes(original);
        using (var file = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            file.Write(bytes, 0, bytes.Length);
        File.Replace(temp, marker, null);
        if (CheckUpgrade(original, current, local) != prior)
            throw new IOException("The installed version changed during setup.");
        string backup = Path.Combine(Path.GetDirectoryName(original),
            "CoreCut-backup-" + prior + "-" + Guid.NewGuid().ToString("N").Substring(0, 12));
        SwitchFolders(original, staged, backup, delegate(string active) {
            CheckMarker(active);
            if (EditorVersion(active) != current)
                throw new IOException("Replacement verification failed.");
        });
    }


    private static bool Managed(string path, string previous, string local, Version version)
    {
        if (Paths.Equals(path, previous)) return true;
        string parent = Path.GetDirectoryName(path);
        bool programs = Paths.Equals(parent, Path.Combine(local, "Programs"));
        if (!programs && !Paths.Equals(parent, Path.Combine(local, "CoreCutUpdates"))) return false;
        string pattern = programs ? @"^CoreCut (\d+\.\d+\.\d+)$" : @"^v(\d+\.\d+\.\d+)$";
        Match match = Regex.Match(Path.GetFileName(path), pattern, RegexOptions.IgnoreCase);
        Version prior;
        return match.Success && Version.TryParse(match.Groups[1].Value, out prior) && prior < version;
    }

    private static void WriteLink(dynamic shell, string path, string folder)
    {
        dynamic link = shell.CreateShortcut(path);
        link.TargetPath = Path.Combine(folder, "CoreCut.exe");
        link.WorkingDirectory = folder;
        link.Save();
    }

    internal static void Shortcuts(string previous, string destination, string release,
                                    string menu, string local)
    {
        string folder = ApplicationFolder(destination);
        if (previous.Length > 0) previous = ApplicationFolder(previous);
        menu = DirectoryPath(menu);
        if (!Regex.IsMatch(release, @"^\d+\.\d+\.\d+$")) throw new ArgumentException("Version");
        var version = new Version(release);
        string editor = Path.Combine(folder, "CoreCut.exe");
        string stable = Path.Combine(menu, "CoreCut.lnk");
        string alternate = Path.Combine(menu, "CoreCut " + release + ".lnk");
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
        bool linked = false;
        bool versioned = false;
        foreach (string file in Directory.GetFiles(menu, "CoreCut*.lnk"))
        {
            if (!Regex.IsMatch(Path.GetFileName(file), @"^CoreCut( \d+\.\d+\.\d+)?\.lnk$",
                               RegexOptions.IgnoreCase)) continue;
            if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) continue;
            dynamic link = shell.CreateShortcut(file);
            string old = link.TargetPath;
            if (String.IsNullOrEmpty(old) || !String.IsNullOrEmpty(link.Arguments)
                || !Paths.Equals(Path.GetFileName(old), "CoreCut.exe")) continue;
            if (!Paths.Equals(old, editor))
            {
                string dir = Path.GetDirectoryName(old);
                if (Paths.Equals(previous, folder) || String.IsNullOrEmpty(dir)
                    || !Managed(dir, previous, local, version)
                    || !File.Exists(old) || !Directory.Exists(Path.Combine(dir, "portable"))) continue;
                ApplicationFolder(dir);
                string id = Guid.NewGuid().ToString("N");
                string temp = Path.Combine(menu, id + ".lnk");
                string backup = Path.Combine(folder, @"portable\shortcut-backups");
                Directory.CreateDirectory(backup);
                DirectoryPath(backup);
                // A user may have chosen another drive for the new installation.
                // Verify the backup there before replacing anything in the menu.
                CopyFile(file, Path.Combine(backup, id + ".lnk.bak"));
                WriteLink(shell, temp, folder);
                File.Replace(temp, file, null);
            }
            linked |= Paths.Equals(file, stable);
            versioned |= Paths.Equals(file, alternate);
        }
        if (linked || (versioned && File.Exists(stable))) return;
        foreach (string file in new[] { stable, alternate })
        {
            if (File.Exists(file) || Directory.Exists(file)) continue;
            string temp = Path.Combine(menu, Guid.NewGuid().ToString("N") + ".lnk");
            WriteLink(shell, temp, folder);
            File.Move(temp, file);
            return;
        }
        throw new IOException("A different shortcut already occupies both names.");
    }

    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (args.Length == 3 && args[0] == "detect")
                return Detect(local, Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                              args[1], args[2]);
            if (args.Length == 4 && args[0] == "prepare")
                Prepare(args[1], args[2], local, args[3]);
            else if (args.Length == 5 && args[0] == "upgrade")
                Upgrade(args[1], args[2], args[3], args[4], local);
            else if (args.Length == 3 && args[0] == "copy")
                CopyProfile(args[1], args[2]);
            else if (args.Length == 4 && args[0] == "link")
                Shortcuts(args[1], args[2], args[3],
                    Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                    local);
            else return 2;
            return 0;
        }
        catch (Exception) { return 1; }
    }
}
