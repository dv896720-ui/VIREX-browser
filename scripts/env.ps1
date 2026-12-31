# Thiết lập môi trường build cho VIREX Browser (Rust + CEF) trên Windows.
# Dùng: . .\scripts\env.ps1   (dot-source để áp dụng vào phiên hiện tại)
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'

$vsRoots = @(
  'C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools',
  'C:\Program Files\Microsoft Visual Studio\2022\Community',
  'C:\Program Files\Microsoft Visual Studio\2022\Professional',
  'C:\Program Files\Microsoft Visual Studio\2022\Enterprise',
  'C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools'
)

$vsRootFound = $null
foreach ($root in $vsRoots) { if (Test-Path $root) { $vsRootFound = $root; break } }

# Nếu cl.exe (MSVC) chưa có trên PATH, nạp môi trường từ vcvars64.bat để CMake/Ninja tìm thấy trình biên dịch.
if (-not (Get-Command cl.exe -ErrorAction SilentlyContinue)) {
  foreach ($root in $vsRoots) {
    $vcvars = Join-Path $root 'VC\Auxiliary\Build\vcvars64.bat'
    if (Test-Path $vcvars) {
      $lines = & cmd.exe /c "`"$vcvars`" >nul 2>&1 && set"
      foreach ($line in $lines) {
        if ($line -match '^([^=][^=]*)=(.*)$') {
          try { Set-Item -Path ("env:" + $matches[1]) -Value $matches[2] -ErrorAction Stop } catch { }
        }
      }
      break
    }
  }
}

$cmake = $null; $ninja = $null
foreach ($root in $vsRoots) {
  if (-not (Test-Path $root)) { continue }
  $cmakeDir = Join-Path $root 'Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin'
  $ninjaDir = Join-Path $root 'Common7\IDE\CommonExtensions\Microsoft\CMake\Ninja'
  if (Test-Path (Join-Path $cmakeDir 'cmake.exe')) { $cmake = Join-Path $cmakeDir 'cmake.exe' }
  if (Test-Path (Join-Path $ninjaDir 'ninja.exe')) { $ninja = $ninjaDir }
  if ($cmake -and $ninja) { break }
}

if (-not $cmake) { $c = Get-Command cmake.exe -ErrorAction SilentlyContinue; if ($c) { $cmake = $c.Source } }
if (-not $ninja) { $n = Get-Command ninja.exe -ErrorAction SilentlyContinue; if ($n) { $ninja = Split-Path $n.Source } }

if ($cmake) { $env:CMAKE = $cmake; $env:Path = (Split-Path $cmake) + ';' + $env:Path } else { Write-Warning 'Không tìm thấy cmake.exe (cần cho CEF wrapper).' }
if ($ninja) { $env:Path = $ninja + ';' + $env:Path } else { Write-Warning 'Không tìm thấy ninja.exe (cần cho CEF wrapper).' }

# Thư mục CEF nhị phân dùng chung (tải một lần bởi build script của cef-rs nếu chưa có).
$sharedCef = Join-Path $env:USERPROFILE '.local\share\cef'
if (-not (Test-Path $sharedCef)) { New-Item -ItemType Directory -Path $sharedCef -Force | Out-Null }
$env:CEF_PATH = $sharedCef

if ($env:VIREX_ENV_QUIET -ne '1') {
  Write-Host "CMAKE    = $env:CMAKE"
  Write-Host "NINJA    = $ninja"
  Write-Host "CEF_PATH = $env:CEF_PATH"
  $cl = Get-Command cl.exe -ErrorAction SilentlyContinue
  if ($cl) { Write-Host "CL       = $($cl.Source)" } else { Write-Warning 'Không tìm thấy cl.exe (MSVC).' }
}
