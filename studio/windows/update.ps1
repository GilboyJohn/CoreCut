# SPDX-License-Identifier: AGPL-3.0-or-later
# Embedded by corecut-host together with transfer.ps1. Parameters travel in
# a child-specific environment, never as interpolated PowerShell code.

function Get-CoreCutPublisher([string]$Path) {
    if (![IO.File]::Exists($Path) -or
        ([IO.File]::GetAttributes($Path) -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'A required file is missing or redirected.'
    }
    $sig = Get-AuthenticodeSignature -LiteralPath $Path
    if ($sig.Status -ne 'Valid' -or $sig.SignatureType -ne 'Authenticode' -or
        !$sig.TimeStamperCertificate -or !$sig.SignerCertificate.Subject -or
        $sig.SignerCertificate.Subject -eq $sig.SignerCertificate.Issuer) {
        throw 'Windows could not verify a trusted, timestamped CoreCut publisher.'
    }
    return $sig.SignerCertificate.Subject
}

function Confirm-CoreCutPackage {
    $homeDir = Assert-CoreCutPath ([IO.Path]::GetDirectoryName($env:CORECUT_OLD_EXE))
    if ([IO.Path]::GetFileName($env:CORECUT_OLD_EXE) -ine 'CoreCut.exe' -or
        ![IO.Directory]::Exists("$homeDir\portable") -or ![IO.File]::Exists("$homeDir\onnxruntime.dll")) {
        throw 'Update a complete Windows installation with its portable folder.'
    }
    $publisher = Get-CoreCutPublisher $env:CORECUT_OLD_EXE
    if (!$env:CORECUT_NEW_SETUP) { return $publisher }
    $file = $env:CORECUT_NEW_SETUP
    $version = $env:CORECUT_NEW_VERSION
    if ($version -notmatch '^\d+\.\d+\.\d+$' -or
        [version]$version -le [version]$env:CORECUT_OLD_VERSION -or
        [IO.Path]::GetFileName($file) -cne "CoreCut-$version-Windows-x64-Setup.exe" -or
        $env:CORECUT_NEW_SHA256 -notmatch '^[0-9a-f]{64}$' -or
        (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $env:CORECUT_NEW_SHA256) {
        throw 'Release identity or download checksum mismatch.'
    }
    if ((Get-CoreCutPublisher $file) -cne $publisher) { throw 'Unexpected setup publisher.' }
    $info = [Diagnostics.FileVersionInfo]::GetVersionInfo($file)
    if ($info.ProductName -cne 'CoreCut' -or $info.ProductVersion -cne $version) {
        throw 'The installer does not match this CoreCut release.'
    }
    return $publisher
}

function Switch-CoreCutFolder([string]$Original,[string]$Staged,[string]$Backup,[scriptblock]$Validate) {
    # Never merge in place, delete the old installation or overwrite a backup.
    [IO.Directory]::Move($Original,$Backup)
    try {
        [IO.Directory]::Move($Staged,$Original)
        try { & $Validate $Original }
        catch {
            [IO.Directory]::Move($Original,$Staged)
            throw
        }
    } catch {
        [IO.Directory]::Move($Backup,$Original)
        throw
    }
}

function Invoke-CoreCutUpdate {
    $folder = Assert-CoreCutPath ([IO.Path]::GetDirectoryName($env:CORECUT_OLD_EXE))
    $parent = [IO.Path]::GetDirectoryName($folder)
    $stamp = [guid]::NewGuid().ToString('N').Substring(0,12)
    $stage = "$parent\CoreCut-new-$stamp"
    $backup = "$parent\CoreCut-backup-$($env:CORECUT_OLD_VERSION)-$stamp"
    $setup = $env:CORECUT_NEW_SETUP
    # Pin the verified installer bytes through the entire extraction.
    $lock = [IO.File]::Open($setup,'Open','Read','Read')
    try {
        $publisher = Confirm-CoreCutPackage
        $owner = Get-Process -Id ([int]$env:CORECUT_PARENT_PID) -ErrorAction SilentlyContinue
        if ($owner -and !$owner.WaitForExit(120000)) { throw 'CoreCut is still running.' }
        Assert-CoreCutClosed $folder
        if ($stage.Length -gt 160) { throw 'The installation folder is too deeply nested.' }
        $proc = Start-Process -FilePath $setup -ArgumentList ('/S /DEST="'+$stage+'"') -PassThru -Wait
        if ($proc.ExitCode -ne 0) { throw 'The installer could not stage the new version.' }
    } finally { $lock.Dispose() }
    $replacement = "$stage\CoreCut.exe"
    if ((Get-CoreCutPublisher $replacement) -cne $publisher) { throw 'Unexpected replacement publisher.' }
    $marker = "$stage\.corecut-installed"
    $encoding = [Text.UnicodeEncoding]::new($false,$false,$true)
    if (([IO.File]::GetAttributes($marker) -band [IO.FileAttributes]::ReparsePoint) -or
        $encoding.GetString([IO.File]::ReadAllBytes($marker)) -cne $stage) {
        throw 'The staged setup marker does not identify this folder.'
    }
    [IO.File]::WriteAllBytes($marker,$encoding.GetBytes($folder))
    Copy-CoreCutData $folder $stage
    Assert-CoreCutClosed $folder
    $version = $env:CORECUT_NEW_VERSION
    try {
        Switch-CoreCutFolder $folder $stage $backup {
            param($active)
            $exe = "$active\CoreCut.exe"
            if ((Get-CoreCutPublisher $exe) -cne $publisher) { throw 'The installed publisher changed.' }
            $build = & $exe --version
            if ($LASTEXITCODE -ne 0 -or "$build" -notmatch ('(^|\s)'+[regex]::Escape($version)+'($|\s)')) {
                throw 'The replacement failed its version check.'
            }
            Start-Process -FilePath $exe -WorkingDirectory $active
        }
    } catch {
        throw "The update failed. Check the original folder and backup $backup. $($_.Exception.Message)"
    }
    New-CoreCutShortcut $folder $version
}
