# Locaryn desktop app release build (Windows).
# Builds the Tauri desktop app and copies bundles to release/desktop/.

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path | Join-Path -ChildPath ".." | Resolve-Path
Set-Location $Root

$ReleaseDir = Join-Path $Root "release"
$DesktopDir = Join-Path $ReleaseDir "desktop"

New-Item -ItemType Directory -Path $DesktopDir -Force | Out-Null

if (-not (Get-Command -Name "pnpm" -ErrorAction SilentlyContinue)) {
    Write-Host "[Locaryn] pnpm not found in PATH. Please install pnpm (https://pnpm.io/installation)." -ForegroundColor Red
    exit 1
}

# Là où cargo dépose ses binaires : `target`, sauf si CARGO_TARGET_DIR dit autre chose.
$TargetDir = if ($env:CARGO_TARGET_DIR) { $env:CARGO_TARGET_DIR } else { Join-Path $Root "target" }

# Les trois compagnons déclarés dans `bundle.externalBin` (tauri.conf.json).
$Sidecars = @("locaryn-daemon", "locaryn", "locaryn-server")

pnpm install
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# Le service embarque l'interface pour navigateur (services/daemon/build.rs).
Write-Host "[Locaryn] Building the web interface..." -ForegroundColor Cyan
pnpm --dir apps/web build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$env:LOCARYN_WEB_REQUIS = "1"

Write-Host "[Locaryn] Building locaryn-daemon, locaryn CLI and locaryn-server in release mode..." -ForegroundColor Cyan
cargo build --release -p locaryn-daemon -p locaryn-cli -p locaryn-server
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$BinariesDir = Join-Path $Root "apps\desktop\src-tauri\binaries"
$ServersDir = Join-Path $ReleaseDir "servers"
New-Item -ItemType Directory -Path $BinariesDir -Force | Out-Null
New-Item -ItemType Directory -Path $ServersDir -Force | Out-Null

foreach ($Sidecar in $Sidecars) {
    $Built = Join-Path $TargetDir "release\$Sidecar.exe"
    Copy-Item $Built (Join-Path $BinariesDir "$Sidecar-x86_64-pc-windows-msvc.exe") -Force
    Copy-Item $Built (Join-Path $ServersDir "$Sidecar.exe") -Force
}

Write-Host "[Locaryn] Building desktop app for Windows..." -ForegroundColor Cyan

Push-Location (Join-Path $Root "apps\desktop")
pnpm tauri build --no-sign
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }
Pop-Location

$BundleDir = Join-Path $TargetDir "release\bundle"
if (Test-Path $BundleDir) {
    Copy-Item "$BundleDir\*" $DesktopDir -Recurse -Force
    Write-Host "[Locaryn] Desktop bundles copied to $DesktopDir" -ForegroundColor Green
} else {
    Write-Warning "Desktop bundle directory not found: $BundleDir"
}
