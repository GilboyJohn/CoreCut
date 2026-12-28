// SPDX-License-Identifier: AGPL-3.0-or-later
// Offline, per-user setup helper. No elevation or security policy changes.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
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
                if (String.IsNullOrEmpty(dir) || !Managed(dir, previous, local, version)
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
            if (args.Length == 3 && args[0] == "copy")
                CopyProfile(args[1], args[2]);
            else if (args.Length == 4 && args[0] == "link")
                Shortcuts(args[1], args[2], args[3],
                    Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));
            else return 2;
            return 0;
        }
        catch (Exception) { return 1; }
    }
}
