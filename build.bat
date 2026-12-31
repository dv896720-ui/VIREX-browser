@echo off
setlocal EnableExtensions
title Build VIREX Browser V2.0 (Release)

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo ========================================================
echo   VIREX Browser V2.0 - Build Script (Release)
echo ========================================================

echo [1/3] Build giao dien shell (TypeScript + CSS -> ui\dist\index.html)...
pushd "%ROOT%\ui"
call npm run typecheck
if errorlevel 1 (
    echo [LOI] Kiem tra kieu TypeScript that bai!
    popd
    exit /b 1
)
call node build.mjs
if errorlevel 1 (
    echo [LOI] Bundle UI that bai!
    popd
    exit /b 1
)
popd

echo [2/3] Nap moi truong MSVC / CMake / Ninja / CEF 158 va build Rust Release...
powershell -NoProfile -ExecutionPolicy Bypass -Command ". '%ROOT%\scripts\env.ps1'; Set-Location '%ROOT%'; cargo build --release"
if errorlevel 1 (
    echo [LOI] Build Rust Release that bai!
    exit /b 1
)

echo [3/3] Hoan tat! File EXE: %ROOT%\target\release\virex.exe
exit /b 0
