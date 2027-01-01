Unicode true
!include "MUI2.nsh"

!cd "${__FILEDIR__}\.."

Name "VIREX Browser 2.0"
OutFile "installer-output\VIREX-Browser-2.0-Setup.exe"
InstallDir "$PROGRAMFILES64\VIREX Browser"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
BrandingText "VIREX Browser 2.0"

!define MUI_ABORTWARNING
!define MUI_ICON "${__FILEDIR__}\..\assets\branding\icons\icon.ico"
!define MUI_UNICON "${__FILEDIR__}\..\assets\branding\icons\icon.ico"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "Install"
    SetOutPath "$INSTDIR"
    File /r "dist\*"

    CreateDirectory "$SMPROGRAMS\VIREX Browser"
    CreateShortcut "$SMPROGRAMS\VIREX Browser\VIREX Browser.lnk" "$INSTDIR\virex.exe"
    CreateShortcut "$DESKTOP\VIREX Browser.lnk" "$INSTDIR\virex.exe"

    WriteUninstaller "$INSTDIR\Uninstall.exe"

    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\VIREX Browser" "DisplayName" "VIREX Browser 2.0"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\VIREX Browser" "DisplayVersion" "2.0"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\VIREX Browser" "InstallLocation" "$INSTDIR"
    WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\VIREX Browser" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd

Section "Uninstall"
    Delete "$DESKTOP\VIREX Browser.lnk"
    Delete "$SMPROGRAMS\VIREX Browser\VIREX Browser.lnk"
    RMDir "$SMPROGRAMS\VIREX Browser"
    DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\VIREX Browser"
    RMDir /r "$INSTDIR"
SectionEnd

