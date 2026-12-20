param(
  [ValidateSet('patch', 'minor', 'major', 'none')]
  [string]$Bump = 'patch'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if ($Bump -ne 'none') {
  $version = (node scripts/bump-version.mjs $Bump).Trim()
  Write-Host "Yeni sürüm: v$version" -ForegroundColor Cyan
} else {
  $version = (node scripts/bump-version.mjs --show).Trim()
  Write-Host "Mevcut sürüm: v$version" -ForegroundColor Cyan
}

Write-Host "UI derleniyor..." -ForegroundColor Yellow
npm --prefix ui/app run build

Write-Host "Rust release ikilileri derleniyor (pmsg, pmsg-server & pmsg-server-setup)..." -ForegroundColor Yellow
cargo build --release -p pmsg -p pmsg-server -p pmsg-server-setup

$outDir = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$desktopZip = Join-Path $outDir "pmsg-v$version-windows-x64.zip"
$serverZip = Join-Path $outDir "pmsg-server-v$version-windows-x64.zip"
$setupZip = Join-Path $outDir "pmsg-server-setup-v$version-windows-x64.zip"

if (Test-Path $desktopZip) { Remove-Item $desktopZip -Force }
if (Test-Path $serverZip) { Remove-Item $serverZip -Force }
if (Test-Path $setupZip) { Remove-Item $setupZip -Force }

$desktopFiles = @('target/release/pmsg.exe', 'LICENSE')
$serverFiles = @(
  'target/release/pmsg-server.exe',
  'apps/server/.env.example',
  'apps/server/docker-compose.yml',
  'LICENSE'
)
$setupFiles = @(
  'target/release/pmsg-server-setup.exe',
  'target/release/pmsg-server.exe',
  'LICENSE'
)
if (Test-Path 'target/release/WebView2Loader.dll') {
  $desktopFiles += 'target/release/WebView2Loader.dll'
  $setupFiles += 'target/release/WebView2Loader.dll'
}

Compress-Archive -Path $desktopFiles -DestinationPath $desktopZip
Compress-Archive -Path $serverFiles -DestinationPath $serverZip
Compress-Archive -Path $setupFiles -DestinationPath $setupZip

Write-Host "Release paketleri hazır:" -ForegroundColor Green
Write-Host "  $desktopZip"
Write-Host "  $serverZip"
Write-Host "  $setupZip"
