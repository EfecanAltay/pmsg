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

Write-Host "Rust release ikilileri derleniyor (pmsg & pmsg-server)..." -ForegroundColor Yellow
cargo build --release -p pmsg -p pmsg-server

$outDir = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$desktopZip = Join-Path $outDir "pmsg-v$version-windows-x64.zip"
$serverZip = Join-Path $outDir "pmsg-server-v$version-windows-x64.zip"

if (Test-Path $desktopZip) { Remove-Item $desktopZip -Force }
if (Test-Path $serverZip) { Remove-Item $serverZip -Force }

Compress-Archive -Path `
  'target/release/pmsg.exe', `
  'target/release/WebView2Loader.dll', `
  'LICENSE' `
  -DestinationPath $desktopZip

Compress-Archive -Path `
  'target/release/pmsg-server.exe', `
  'apps/server/.env.example', `
  'apps/server/docker-compose.yml', `
  'LICENSE' `
  -DestinationPath $serverZip

Write-Host "Release paketleri hazır:" -ForegroundColor Green
Write-Host "  $desktopZip"
Write-Host "  $serverZip"
