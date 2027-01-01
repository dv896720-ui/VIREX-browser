@echo off
setlocal EnableExtensions
title Package VIREX Browser 2.0

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
set "DIST=%ROOT%\dist"
set "REL=%ROOT%\target\release"
set "CEF=%USERPROFILE%\.local\share\cef\158.0.7\cef_windows_x86_64"

echo ========================================================
echo   VIREX Browser 2.0 - Runtime Packaging
echo ========================================================

if not exist "%REL%\virex.exe" (
    echo [ERROR] Missing virex.exe
    exit /b 1
)

if not exist "%CEF%\locales\en-US.pak" (
    echo [ERROR] Missing CEF locales
    exit /b 1
)

echo [1/4] Checking required CEF files...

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
    if not exist "%CEF%\%%F" (
        echo [ERROR] Missing required file: %%F
        exit /b 1
    )
)

echo [2/4] Preparing clean dist directory...

if exist "%DIST%" rmdir /s /q "%DIST%"
if exist "%DIST%" (
    echo [ERROR] Cannot clean dist directory
    exit /b 1
)

mkdir "%DIST%"
if errorlevel 1 exit /b 1

mkdir "%DIST%\locales"
if errorlevel 1 exit /b 1

echo [3/4] Copying application and CEF runtime...

copy /y "%REL%\virex.exe" "%DIST%\virex.exe" >nul
if errorlevel 1 exit /b 1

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
    copy /y "%CEF%\%%F" "%DIST%\%%F" >nul
    if errorlevel 1 (
        echo [ERROR] Failed copying %%F
        exit /b 1
    )
)

echo [4/4] Copying CEF locales...

xcopy "%CEF%\locales\*" "%DIST%\locales\" /E /I /Y /Q >nul
if errorlevel 1 (
    echo [ERROR] Failed copying CEF locales
    exit /b 1
)

if not exist "%DIST%\virex.exe" exit /b 1
if not exist "%DIST%\libcef.dll" exit /b 1
if not exist "%DIST%\locales\en-US.pak" exit /b 1

echo.
echo Packaging completed successfully.
echo Runtime directory: %DIST%
echo Main executable: %DIST%\virex.exe
exit /b 0
