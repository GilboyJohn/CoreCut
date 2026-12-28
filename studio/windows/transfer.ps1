# SPDX-License-Identifier: AGPL-3.0-or-later
# This file is also embedded as a literal in the signed Windows editor.
param([string]$Previous, [string]$Destination, [string]$ShortcutVersion)
$env:PSModulePath = "$PSHOME\Modules"

function Assert-CoreCutPath([string]$Path) {
    if ($Path -notmatch '^[A-Za-z]:\\' -or $Path.Substring(2).Contains(':')) {
        throw 'Choose an ordinary folder on a local drive.'
    }
    $full = [IO.Path]::GetFullPath($Path).TrimEnd('\')
    if ($full.Length -le 3 -or $Path.TrimEnd('\') -ne $full -or
        [IO.DriveInfo]::new($full.Substring(0,3)).DriveType -notin 'Fixed','Removable') {
        throw 'Unsupported installation path.'
    }
    for ($dir = [IO.DirectoryInfo]::new($full); $dir; $dir = $dir.Parent) {
        if ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw 'Linked directories are not supported. No files were replaced.'
        }
    }
    return $full
}

function Copy-CoreCutData([string]$From, [string]$To) {
    $source = Assert-CoreCutPath $From
    $target = Assert-CoreCutPath $To
    if (($source+'\').StartsWith(($target+'\'),[StringComparison]::OrdinalIgnoreCase) -or
        ($target+'\').StartsWith(($source+'\'),[StringComparison]::OrdinalIgnoreCase)) {
        throw 'Choose separate folders.'
    }
    $pending = [Collections.Generic.Stack[string]]::new()
    $pending.Push($source)
    while ($pending.Count) {
        $folder = $pending.Pop()
        foreach ($path in [IO.Directory]::EnumerateFileSystemEntries($folder)) {
            $relative = $path.Substring($source.Length+1)
            $dest = [IO.Path]::Combine($target,$relative)
            $attrs = [IO.File]::GetAttributes($path)
            if ($attrs -band [IO.FileAttributes]::ReparsePoint) {
                throw 'The old folder contains a link. Keep it intact and move your data manually.'
            }
            if ([IO.File]::Exists($dest) -or [IO.Directory]::Exists($dest)) {
                $current = [IO.File]::GetAttributes($dest)
                if ($current -band [IO.FileAttributes]::ReparsePoint) { throw 'Unexpected destination link.' }
                if (($attrs -band [IO.FileAttributes]::Directory) -ne ($current -band [IO.FileAttributes]::Directory)) {
                    throw 'A file and a directory conflict. The original is unchanged.'
                }
            }
            if ($attrs -band [IO.FileAttributes]::Directory) {
                [void][IO.Directory]::CreateDirectory($dest)
                $pending.Push($path)
                continue
            }
            # The signed setup is authoritative for its own resources. Never
            # mix an old runtime with the new one. Keep all originals intact.
            if ([IO.File]::Exists($dest)) { continue }
            if ($relative -match '\.(exe|dll|com|sys|scr|msi|ps1|cmd|bat|vbs|lnk)$') { continue }
            [IO.File]::Copy($path,$dest,$false)
            if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne
                (Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash) {
                throw 'A copied file changed. Close the editor and retry.'
            }
        }
    }
}

function Assert-CoreCutClosed([string]$Folder) {
    $editor = [IO.Path]::Combine($Folder,'CoreCut.exe')
    foreach ($process in [Diagnostics.Process]::GetProcessesByName('CoreCut')) {
        try {
            if (!$process.HasExited -and $process.MainModule.FileName -eq $editor) {
                throw 'Close all CoreCut windows and retry.'
            }
        } finally { $process.Dispose() }
    }
}

function Set-CoreCutLinks([string]$Folder,[string]$Version,[string]$Menu,[string]$Programs,[string]$Earlier) {
    $Folder = Assert-CoreCutPath $Folder
    $Menu = Assert-CoreCutPath $Menu
    if ($Version -notmatch '^\d+\.\d+\.\d+$' -or ![IO.File]::Exists("$Folder\CoreCut.exe")) {
        throw 'Invalid CoreCut shortcut target.'
    }
    $shell = New-Object -ComObject WScript.Shell
    $stable = "$Menu\CoreCut.lnk"
    $linked = $false
    foreach ($file in [IO.Directory]::EnumerateFiles($Menu,'CoreCut*.lnk')) {
        if ([IO.Path]::GetFileName($file) -notmatch '^CoreCut( \d+\.\d+\.\d+)?\.lnk$' -or
            ([IO.File]::GetAttributes($file) -band [IO.FileAttributes]::ReparsePoint)) { continue }
        $entry = $shell.CreateShortcut($file)
        $target = $entry.TargetPath
        if (!$target -or $entry.Arguments -or [IO.Path]::GetFileName($target) -ine 'CoreCut.exe') { continue }
        if ($target -eq "$Folder\CoreCut.exe") {
            if ($file -eq $stable) { $linked = $true }
            continue
        }
        $dir = [IO.Path]::GetDirectoryName($target)
        $prior = [IO.Path]::GetFileName($dir)
        $base = [IO.Path]::GetDirectoryName($dir)
        $owned = ($Earlier -and $dir -eq $Earlier) -or
            ($base -eq "$Programs\Programs" -and $prior -match '^CoreCut (\d+\.\d+\.\d+)$' -and [version]$Matches[1] -lt [version]$Version) -or
            ($base -eq "$Programs\CoreCutUpdates" -and $prior -match '^v(\d+\.\d+\.\d+)$' -and [version]$Matches[1] -lt [version]$Version)
        if (!$owned -or ![IO.Directory]::Exists("$dir\portable") -or ![IO.File]::Exists($target)) { continue }
        $stamp = [guid]::NewGuid().ToString('N')
        $tmp = "$Menu\$stamp.lnk"
        $replacement = $shell.CreateShortcut($tmp)
        $replacement.TargetPath = "$Folder\CoreCut.exe"
        $replacement.WorkingDirectory = $Folder
        $replacement.Save()
        $backup = "$Folder\portable\shortcut-backups"
        [void][IO.Directory]::CreateDirectory($backup)
        [void](Assert-CoreCutPath $backup)
        [IO.File]::Replace($tmp,$file,"$backup\$stamp.lnk.bak")
        if ($file -eq $stable) { $linked = $true }
    }
    if ($linked) { return }
    foreach ($link in @($stable,"$Menu\CoreCut $Version.lnk")) {
        if ([IO.File]::Exists($link)) {
            if ($shell.CreateShortcut($link).TargetPath -eq "$Folder\CoreCut.exe") { return }
            continue
        }
        $tmp = "$Menu\$([guid]::NewGuid().ToString('N')).lnk"
        $entry = $shell.CreateShortcut($tmp)
        $entry.TargetPath = "$Folder\CoreCut.exe"
        $entry.WorkingDirectory = $Folder
        $entry.Save()
        [IO.File]::Move($tmp,$link)
        return
    }
    throw 'The Start menu already has a different CoreCut shortcut.'
}

function New-CoreCutShortcut([string]$Folder,[string]$Version,[string]$Earlier) {
    Set-CoreCutLinks $Folder $Version ([Environment]::GetFolderPath('Programs')) ([Environment]::GetFolderPath('LocalApplicationData')) $Earlier
}

# Standalone use by the installer. A copied profile is never merged
# with an existing destination by the setup wizard.
# The updater includes these functions without supplying any arguments.
if ($ShortcutVersion) {
    $ErrorActionPreference = 'Stop'
    New-CoreCutShortcut $Destination $ShortcutVersion $Previous
} elseif ($Previous -or $Destination) {
    $ErrorActionPreference = 'Stop'
    $root = Assert-CoreCutPath $Previous
    $fresh = Assert-CoreCutPath $Destination
    foreach ($folder in @($root,$fresh)) {
        if (![IO.File]::Exists("$folder\CoreCut.exe") -or ![IO.Directory]::Exists("$folder\portable")) {
            throw 'Select a CoreCut installation with a portable folder.'
        }
    }
    Assert-CoreCutClosed $root
    Copy-CoreCutData "$root\portable" "$fresh\portable"
}
