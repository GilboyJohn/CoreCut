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
!define MUI_WELCOMEPAGE_TEXT "Install CoreCut and add a shortcut to your Start menu.$\r$\n$\r$\nYou can copy settings and projects from an older portable installation. Setup leaves the original folder intact.$\r$\n$\r$\nThis build needs a CPU with AVX2 and the Microsoft Visual C++ x64 runtime."
!insertmacro MUI_PAGE_WELCOME
!define MUI_DIRECTORYPAGE_TEXT_TOP "Choose a new, writable folder on this computer. Keep your projects outside the application folder. CoreCut stores portable settings beside the editor."
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE CheckDestination
!insertmacro MUI_PAGE_DIRECTORY
Page custom MigrationPage MigrationLeave
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "CoreCut is ready"
!define MUI_FINISHPAGE_TEXT "Open CoreCut.exe to start editing. Keep the runtime files and portable folder together.$\r$\n$\r$\nInstalled in $INSTDIR"
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchCoreCut
!define MUI_FINISHPAGE_RUN_TEXT "Launch CoreCut"
!define MUI_FINISHPAGE_RUN_NOTCHECKED
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_LANGUAGE "English"

!macro FindPrevious PreviousVersion
  ${If} ${FileExists} "$LOCALAPPDATA\CoreCutUpdates\v${PreviousVersion}\CoreCut.exe"
    StrCpy $OldFolder "$LOCALAPPDATA\CoreCutUpdates\v${PreviousVersion}"
  ${EndIf}
  ${If} ${FileExists} "$LOCALAPPDATA\Programs\CoreCut ${PreviousVersion}\CoreCut.exe"
    StrCpy $OldFolder "$LOCALAPPDATA\Programs\CoreCut ${PreviousVersion}"
  ${EndIf}
!macroend

Function .onInit
  SetShellVarContext current
  StrCpy $Migrate 0
  StrCpy $OldFolder ""
  !insertmacro FindPrevious "0.2.14"
  !insertmacro FindPrevious "0.2.15"
  !insertmacro FindPrevious "0.2.16"
  !insertmacro FindPrevious "0.2.17"
  !insertmacro FindPrevious "0.2.18"
  !insertmacro FindPrevious "0.2.19"
  ${Unless} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "CoreCut needs 64-bit Windows." /SD IDOK
    SetErrorLevel 3
    Abort
  ${EndUnless}
  ; A silent run must specify a separate, explicit destination. Never
  ; install to the normal user location if an unattended argument was lost.
  IfSilent 0 ready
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
  ready:
FunctionEnd

Function MigrationPage
  !insertmacro MUI_HEADER_TEXT "Bring your data with you" "Copy data from an earlier portable version of CoreCut."
  nsDialogs::Create 1018
  Pop $0
  StrCmp $0 error 0 +2
    Abort
  ${NSD_CreateCheckbox} 0 0 100% 20u "Copy my settings and portable projects"
  Pop $MigrateBox
  ${NSD_SetState} $MigrateBox $Migrate
  ${NSD_CreateLabel} 0 28u 100% 30u "Close the earlier editor, then choose the folder containing its CoreCut.exe and portable folder."
  Pop $0
  ${NSD_CreateDirRequest} 0 62u 74% 15u "$OldFolder"
  Pop $FolderInput
  ${NSD_CreateBrowseButton} 76% 61u 24% 17u "Browse..."
  Pop $0
  ${NSD_OnClick} $0 BrowsePrevious
  ${NSD_CreateLabel} 0 88u 100% 48u "Setup leaves the old version, your original media and projects outside its portable folder in place. Keep that installation until you have checked the new one."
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
  ${NSD_Check} $MigrateBox
  done:
FunctionEnd

Function MigrationLeave
  ${NSD_GetState} $MigrateBox $Migrate
  ${NSD_GetText} $FolderInput $OldFolder
  StrCmp $Migrate 1 0 done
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
  IfFileExists "$OldFolder\portable\." done invalid
  invalid:
    MessageBox MB_OK|MB_ICONEXCLAMATION "Select a CoreCut installation folder or clear the copy option."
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
  SetOutPath "$INSTDIR"
  IfSilent done
  InitPluginsDir
  ; Use a build-time compiled helper. Shell policy and per-user script
  ; execution settings stay untouched, including on a Restricted host.
  File "/oname=$PLUGINSDIR\CoreCutTransfer.exe" "CoreCutTransfer.exe"
  IfErrors migrationFailed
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
    StrCmp $Migrate 1 +2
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
    ClearErrors
    FileOpen $3 "$INSTDIR\.corecut-installed" w
    IfErrors failed
    FileWriteUTF16LE $3 "$INSTDIR"
    FileClose $3
    IfErrors failed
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
