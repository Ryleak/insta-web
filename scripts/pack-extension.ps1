# Builds a clean Chrome Web Store / Edge Add-ons upload ZIP in dist-extension/
# Strips localhost/127.0.0.1 dev permissions and markdown docs from the store package.

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = Split-Path -Parent $PSScriptRoot
$extDir = Join-Path $root 'extension'
$outDir = Join-Path $root 'dist-extension'
$stageDir = Join-Path $outDir 'stage'
$zipPath = Join-Path $outDir 'insta-web-extension-store.zip'

if (Test-Path $stageDir) { Remove-Item -Recurse -Force $stageDir }
if (Test-Path $zipPath) { Remove-Item -Force $zipPath }
New-Item -ItemType Directory -Force -Path $stageDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $stageDir 'icons') | Out-Null

# Copy runtime extension files only
foreach ($file in @('background.js', 'insta-web-bridge.js', 'popup.html', 'popup.js')) {
  Copy-Item (Join-Path $extDir $file) (Join-Path $stageDir $file)
}
Copy-Item (Join-Path $extDir 'icons\*.png') (Join-Path $stageDir 'icons')

# Write store-clean manifest.json (UTF-8 without BOM, without localhost/127.0.0.1)
$manifest = Get-Content (Join-Path $extDir 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$manifest.host_permissions = @(
  'https://www.instagram.com/*',
  'https://ryleak.github.io/*'
)
$manifest.content_scripts[0].matches = @(
  'https://ryleak.github.io/insta-web/*'
)
$jsonText = $manifest | ConvertTo-Json -Depth 10
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $stageDir 'manifest.json'), $jsonText, $utf8NoBom)

[System.IO.Compression.ZipFile]::CreateFromDirectory($stageDir, $zipPath)
Remove-Item -Recurse -Force $stageDir

$publicZip = Join-Path $root 'public\insta-web-extension.zip'
Copy-Item $zipPath $publicZip -Force

$info = Get-Item $zipPath
Write-Host "Store package ready: $($info.FullName) ($($info.Length) bytes)"
Write-Host "Public download updated: $publicZip"
