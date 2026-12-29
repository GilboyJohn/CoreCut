; SPDX-License-Identifier: AGPL-3.0-or-later
; Compile only from setup.py, which checks the compiler and stages the files.
Unicode true
RequestExecutionLevel user
ManifestDPIAware true
ManifestSupportedOS all
CRCCheck force
AllowSkipFiles off
SetCompressor /SOLID zlib

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"
!include "nsDialogs.nsh"
Var OldFolder
Var Migrate
Var FolderInput
Var MigrateBox
Var UpgradeBox
Var NewBox
Var Detected
Var Stage
Var Prior

!define EDITION "CoreCut ${VERSION}"
!define DEFAULT_DIR "$LOCALAPPDATA\Programs\${EDITION}"
Name "${EDITION}"
OutFile "CoreCut-${VERSION}-Windows-x64-Setup.exe"
InstallDir "${DEFAULT_DIR}"
BrandingText "CoreCut for Windows x64"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1033 "ProductName" "CoreCut"
!ifdef MANUAL_NOTICE
VIAddVersionKey /LANG=1033 "FileDescription" "${MANUAL_NOTICE}"
!else
VIAddVersionKey /LANG=1033 "FileDescription" "CoreCut setup for Windows x64"
!endif
VIAddVersionKey /LANG=1033 "LegalCopyright" "Copyright 2026 Jareer Abdullah and contributors. CoreCut contributors."
VIAddVersionKey /LANG=1033 "FileVersion" "${VERSION}.0"
VIAddVersionKey /LANG=1033 "ProductVersion" "${VERSION}"

!define MUI_ICON "corecut.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install ${EDITION}"
!define MUI_WELCOMEPAGE_TEXT "Install CoreCut and add a shortcut to your Start menu.$\r$\n$\r$\nClose CoreCut first. Setup can replace an earlier installation with a backup, or install a separate copy.$\r$\n$\r$\nThis build needs a CPU with AVX2 and the Microsoft Visual C++ x64 runtime."
!insertmacro MUI_PAGE_WELCOME
Page custom MigrationPage MigrationLeave
!define MUI_PAGE_CUSTOMFUNCTION_PRE DestinationPage
!define MUI_DIRECTORYPAGE_TEXT_TOP "Choose a new, writable folder on this computer. Keep your projects outside the application folder. CoreCut stores portable settings beside the editor."
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE CheckDestination
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "CoreCut is ready"
!define MUI_FINISHPAGE_TEXT "Open CoreCut.exe to start editing. Keep the runtime files and portable folder together.$\r$\n$\r$\nInstalled in $INSTDIR"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchCoreCut
!define MUI_FINISHPAGE_RUN_TEXT "Launch CoreCut"
!define MUI_FINISHPAGE_RUN_NOTCHECKED
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  SetShellVarContext current
  ; 0 = new copy, 1 = copy data, 2 = replace the selected installation.
  StrCpy $Migrate 0
  StrCpy $OldFolder ""
  StrCpy $Detected ""
  ${Unless} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "CoreCut needs 64-bit Windows." /SD IDOK
    SetErrorLevel 3
    Abort
  ${EndUnless}
  ; A silent run must specify a separate, explicit destination. Never
  ; install to the normal user location if an unattended argument was lost.
  IfSilent 0 interactive
    ${GetParameters} $0
    ClearErrors
    ${GetOptions} $0 "/DEST=" $1
    IfErrors invalid
    StrCmp $1 "" invalid
    StrCpy $INSTDIR $1
    Goto ready
  invalid:
    SetErrorLevel 4
    Abort
  interactive:
    InitPluginsDir
    ClearErrors
    File "/oname=$PLUGINSDIR\CoreCutTransfer.exe" "CoreCutTransfer.exe"
    IfErrors ready
    ExecWait '"$PLUGINSDIR\CoreCutTransfer.exe" detect "${VERSION}" "$PLUGINSDIR\previous.txt"' $0
    IfErrors ready
    StrCmp $0 0 read
    StrCmp $0 3 read ready
    read:
    FileOpen $1 "$PLUGINSDIR\previous.txt" r
    IfErrors ready
    FileReadUTF16LE $1 $Detected
    StrCpy $Detected $Detected -2
    FileReadUTF16LE $1 $OldFolder
    FileClose $1
    IfErrors ready
    StrCmp $0 0 0 portable
      StrCpy $Migrate 2
      Goto ready
    portable:
      StrCpy $Migrate 1
  ready:
FunctionEnd

Function DestinationPage
  ; In-place upgrades extract into a new sibling, never onto the old files.
  StrCmp $Migrate 2 0 +2
    Abort
FunctionEnd

Function MigrationPage
  !insertmacro MUI_HEADER_TEXT "Choose how to install CoreCut" "Close the earlier editor before continuing."
  nsDialogs::Create 1018
  Pop $0
  StrCmp $0 error 0 +2
    Abort
  StrCpy $1 "Earlier CoreCut folder"
  StrCmp $Detected "" +2
    StrCpy $1 "Found CoreCut $Detected. Check the folder before continuing."
  ${NSD_CreateLabel} 0 0 100% 14u "$1"
  Pop $0
  ${NSD_CreateDirRequest} 0 16u 74% 15u "$OldFolder"
  Pop $FolderInput
  ${NSD_CreateBrowseButton} 76% 15u 24% 17u "Browse..."
  Pop $0
  ${NSD_OnClick} $0 BrowsePrevious
  ${NSD_CreateRadioButton} 0 41u 100% 14u "&Replace the earlier version and keep my data"
  Pop $UpgradeBox
  ${NSD_CreateRadioButton} 0 59u 100% 14u "&Keep both and copy my settings and portable projects"
  Pop $MigrateBox
  ${NSD_CreateRadioButton} 0 77u 100% 14u "Install a &new copy without importing data"
  Pop $NewBox
  ${If} $Migrate = 2
    ${NSD_Check} $UpgradeBox
  ${ElseIf} $Migrate = 1
    ${NSD_Check} $MigrateBox
  ${Else}
    ${NSD_Check} $NewBox
  ${EndIf}
  ${NSD_CreateLabel} 0 101u 100% 37u "Replacing keeps the same path and saves the original folder beside it as CoreCut-backup. For a portable ZIP, choose Keep both."
  Pop $0
  nsDialogs::Show
FunctionEnd

Function BrowsePrevious
  Pop $0
  ${NSD_GetText} $FolderInput $OldFolder
  nsDialogs::SelectFolderDialog "Previous CoreCut installation" "$OldFolder"
  Pop $0
  StrCmp $0 error done
  ${NSD_SetText} $FolderInput $0
  ${NSD_GetState} $NewBox $1
  ${If} $1 = 1
    ${NSD_Uncheck} $NewBox
    ${NSD_Check} $MigrateBox
  ${EndIf}
  done:
FunctionEnd

Function MigrationLeave
  ${NSD_GetState} $MigrateBox $Migrate
  ${NSD_GetState} $UpgradeBox $0
  StrCmp $0 1 0 +2
    StrCpy $Migrate 2
  ${NSD_GetText} $FolderInput $OldFolder
  StrCmp $Migrate 0 done
  ; A trailing separator would escape the final quote of a command argument.
  trim:
    StrCpy $0 $OldFolder 1 -1
    StrCmp $0 "\" 0 check
    StrCpy $OldFolder $OldFolder -1
    Goto trim
  check:
    StrLen $0 $OldFolder
    IntCmp $0 3 invalid invalid
  IfFileExists "$OldFolder\CoreCut.exe" 0 invalid
  IfFileExists "$OldFolder\portable\." 0 invalid
  StrCmp $Migrate 2 0 done
  Delete "$PLUGINSDIR\stage.txt"
  ClearErrors
  ExecWait '"$PLUGINSDIR\CoreCutTransfer.exe" prepare "$OldFolder" "${VERSION}" "$PLUGINSDIR\stage.txt"' $0
  IfErrors unsafe
  StrCmp $0 0 0 unsafe
  FileOpen $1 "$PLUGINSDIR\stage.txt" r
  IfErrors unsafe
  FileReadUTF16LE $1 $Prior
  StrCpy $Prior $Prior -2
  FileReadUTF16LE $1 $Stage
  FileClose $1
  IfErrors unsafe
  Goto done
  unsafe:
    MessageBox MB_OK|MB_ICONEXCLAMATION "Close CoreCut and choose an older setup installation. For a portable, moved or customized folder, choose Keep both."
    Abort
  invalid:
    MessageBox MB_OK|MB_ICONEXCLAMATION "Select the folder containing CoreCut.exe and portable, or install a new copy."
    Abort
  done:
FunctionEnd

Function CheckDestination
  ; Leave room for all nested application files within Win32 path limits.
  StrLen $0 $INSTDIR
  ${If} $0 > ${MAX_DIR}
    Goto invalid
  ${EndIf}
  StrCpy $0 $INSTDIR 2 1
  StrCmp $0 ":\" 0 invalid
  StrCpy $0 $INSTDIR 3
  System::Call 'kernel32::GetDriveTypeW(w r0)i.r1'
  ; Accept removable or fixed local volumes.
  StrCmp $1 2 local
  StrCmp $1 3 local invalid
  local:
    StrCpy $0 $INSTDIR
    System::Call 'kernel32::GetFileAttributesW(w r0)i.r1'
    StrCmp $1 -1 ok
  invalid:
    MessageBox MB_OK|MB_ICONEXCLAMATION "Choose a short, new folder name on a local drive. Existing folders are left untouched." /SD IDOK
    IfSilent 0 +2
      SetErrorLevel 5
    Abort
  ok:
FunctionEnd

Section "CoreCut"
  StrCmp $Migrate 2 0 +2
    StrCpy $INSTDIR $Stage
  Call CheckDestination
  ${GetParent} "$INSTDIR" $0
  ClearErrors
  CreateDirectory "$0"
  IfErrors failed
  ; Atomic exclusive creation protects existing installs even on a race.
  StrCpy $0 $INSTDIR
  System::Call 'kernel32::CreateDirectoryW(w r0, p 0)i.r1'
  StrCmp $1 0 failed
  ClearErrors
  SetOutPath "$INSTDIR"
  IfErrors failed
  SetOverwrite off
  File /r "payload\*"
  IfErrors failed
  ClearErrors
  FileOpen $3 "$INSTDIR\.corecut-installed" w
  IfErrors failed
  FileWriteUTF16LE $3 "$INSTDIR"
  FileClose $3
  IfErrors failed
  IfSilent done
  ; Release the staging directory as our working directory before renaming.
  SetOutPath "$PLUGINSDIR"
  StrCmp $Migrate 2 0 migrate
    ClearErrors
    ExecWait '"$PLUGINSDIR\CoreCutTransfer.exe" upgrade "$OldFolder" "$INSTDIR" "${VERSION}" "$Prior"' $0
    IfErrors upgradeFailed
    StrCmp $0 0 0 upgradeFailed
    StrCpy $INSTDIR $OldFolder
    Goto shortcut
  upgradeFailed:
    MessageBox MB_OK|MB_ICONSTOP "Setup could not replace CoreCut. Check the original folder and its CoreCut-backup sibling. Keep both until you have verified your projects."
    SetErrorLevel 8
    Abort
  migrate:
  StrCmp $Migrate 1 0 shortcut
    ClearErrors
    ExecWait '"$PLUGINSDIR\CoreCutTransfer.exe" copy "$OldFolder" "$INSTDIR"' $0
    IfErrors migrationFailed
    StrCmp $0 0 shortcut migrationFailed
  migrationFailed:
    MessageBox MB_OK|MB_ICONSTOP "CoreCut could not finish copying your data. The old version is intact. Close it, check disk space and select a fresh destination before retrying."
    SetErrorLevel 7
    Abort
  shortcut:
    StrCmp $Migrate 0 0 +2
      StrCpy $OldFolder ""
    ClearErrors
    ExecWait '"$PLUGINSDIR\CoreCutTransfer.exe" link "$OldFolder" "$INSTDIR" "${VERSION}"' $0
    IfErrors 0 +2
      StrCpy $0 1
    StrCmp $0 0 done
    Call StartMenuLink
  Goto done
  failed:
    MessageBox MB_OK|MB_ICONSTOP "CoreCut could not finish setup. Check the disk space and try a different new folder." /SD IDOK
    SetErrorLevel 6
    Abort
  done:
SectionEnd

Function LaunchCoreCut
  IfSilent done
  IfFileExists "$INSTDIR\CoreCut.exe" 0 failed
  ClearErrors
  SetOutPath "$INSTDIR"
  IfErrors failed
  Exec '"$INSTDIR\CoreCut.exe"'
  IfErrors failed done
  failed:
    MessageBox MB_OK|MB_ICONEXCLAMATION "Windows could not launch CoreCut. Check the installation folder and try opening $INSTDIR\CoreCut.exe directly."
  done:
FunctionEnd

Function StartMenuLink
  IfSilent done
  IfFileExists "$INSTDIR\CoreCut.exe" 0 occupied
  ; Create the link privately, then copy it only if the final name is free.
  ; CopyFileW with bFailIfExists protects an existing link even on a race.
  ClearErrors
  InitPluginsDir
  SetOutPath "$INSTDIR"
  CreateDirectory "$SMPROGRAMS"
  IfErrors occupied
  CreateShortcut "$PLUGINSDIR\CoreCut.lnk" "$INSTDIR\CoreCut.exe"
  IfErrors occupied
  StrCpy $0 "$PLUGINSDIR\CoreCut.lnk"
  StrCpy $1 "$SMPROGRAMS\CoreCut.lnk"
  System::Call 'kernel32::CopyFileW(w r0, w r1, i 1)i.r2'
  StrCmp $2 0 0 done
  StrCpy $1 "$SMPROGRAMS\${EDITION}.lnk"
  System::Call 'kernel32::CopyFileW(w r0, w r1, i 1)i.r2'
  StrCmp $2 0 occupied done
  occupied:
    MessageBox MB_OK|MB_ICONINFORMATION "The shortcut could not be created or already exists. You can open $INSTDIR\CoreCut.exe directly."
  done:
FunctionEnd
