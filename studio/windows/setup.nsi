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

!define EDITION "CoreCut ${VERSION}"
!define DEFAULT_DIR "$LOCALAPPDATA\Programs\${EDITION}"
Name "${EDITION}"
OutFile "CoreCut-${VERSION}-Windows-x64-Setup.exe"
InstallDir "${DEFAULT_DIR}"
BrandingText "CoreCut for Windows x64"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1033 "ProductName" "CoreCut"
VIAddVersionKey /LANG=1033 "FileDescription" "CoreCut setup for Windows x64"
VIAddVersionKey /LANG=1033 "LegalCopyright" "Copyright 2026 Jareer Abdullah and contributors. CoreCut contributors."
VIAddVersionKey /LANG=1033 "FileVersion" "${VERSION}.0"
VIAddVersionKey /LANG=1033 "ProductVersion" "${VERSION}"

!define MUI_ICON "corecut.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Install ${EDITION}"
!define MUI_WELCOMEPAGE_TEXT "Set up CoreCut and its offline effects and sounds for this Windows account.$\r$\n$\r$\nChoose a new folder. Earlier versions, settings and projects stay where they are.$\r$\n$\r$\nThis build needs a CPU with AVX2 and the Microsoft Visual C++ x64 runtime."
!insertmacro MUI_PAGE_WELCOME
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
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Create a Start menu shortcut"
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION StartMenuLink
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  SetShellVarContext current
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
  StrCpy $1 "$SMPROGRAMS\${EDITION}.lnk"
  System::Call 'kernel32::CopyFileW(w r0, w r1, i 1)i.r2'
  StrCmp $2 0 occupied done
  occupied:
    MessageBox MB_OK|MB_ICONINFORMATION "The shortcut could not be created or already exists. You can open $INSTDIR\CoreCut.exe directly."
  done:
FunctionEnd
