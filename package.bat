@echo off
setlocal EnableExtensions
title Package VIREX Browser V2.0

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
set "DIST=%ROOT%\dist"
set "REL=%ROOT%\target\release"
set "CEF=%USERPROFILE%\.local\share\cef\158.0.7\cef_windows_x86_64"

echo ========================================================
echo   VIREX Browser V2.0 - Dong goi phat hanh (dist\)
echo ========================================================

if not exist "%REL%\virex.exe" (
    echo [LOI] Chua co %REL%\virex.exe. Hay chay build.bat truoc!
    exit /b 1
)
if not exist "%CEF%\libcef.dll" (
    echo [LOI] Khong tim thay CEF 158 SDK tai %CEF%!
    exit /b 1
)

echo [1/4] Chuan bi thu muc dist\...
if exist "%DIST%" rmdir /s /q "%DIST%"
mkdir "%DIST%"
mkdir "%DIST%\locales"

echo [2/4] Sao chep virex.exe...
copy /y "%REL%\virex.exe" "%DIST%\virex.exe" >nul
if errorlevel 1 (
    echo [LOI] Khong the sao chep virex.exe!
    exit /b 1
)

echo [3/4] Sao chep CEF 158 DLL, resources va locales...
for %%F in (
    libcef.dll
    chrome_elf.dll
    d3dcompiler_47.dll
    dxcompiler.dll
    icudtl.dat
    resources.pak
    chrome_100_percent.pak
    chrome_200_percent.pak
    v8_context_snapshot.bin
    vk_swiftshader.dll
    vk_swiftshader_icd.json
    vulkan-1.dll
) do (
    if exist "%CEF%\%%F" (
        copy /y "%CEF%\%%F" "%DIST%\%%F" >nul
    )
)

xcopy /y /q /s "%CEF%\locales\*" "%DIST%\locales\" >nul

echo [4/4] Tao huong dan chay nhanh trong dist\...
if exist "%ROOT%\README.md" copy /y "%ROOT%\README.md" "%DIST%\README.md" >nul

echo.
echo Hoan tat dong goi!
echo Thu muc phat hanh: %DIST%
echo Chay ung dung:     %DIST%\virex.exe
exit /b 0
