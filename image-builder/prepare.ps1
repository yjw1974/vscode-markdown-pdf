param([string]$ContextPath = (Join-Path $PSScriptRoot 'context'))

$ErrorActionPreference = 'Stop'
$source = Split-Path -Parent $PSScriptRoot
$context = [System.IO.Path]::GetFullPath($ContextPath)

Push-Location $source
try {
    npm run build:cli
    if ($LASTEXITCODE -ne 0) { throw 'CLI build failed.' }
} finally { Pop-Location }

foreach ($directory in @('extension', 'extension\node_modules', 'css', 'webfonts')) {
    New-Item -ItemType Directory -Force -Path (Join-Path $context $directory) | Out-Null
}
foreach ($directory in @('data', 'styles', 'template')) {
    $target = Join-Path $context "extension\$directory"
    New-Item -ItemType Directory -Force -Path $target | Out-Null
    Copy-Item -Recurse -Force (Join-Path $source "$directory\*") $target
}
Copy-Item -Force (Join-Path $source 'package.json') (Join-Path $context 'extension\package.json')
foreach ($package in @('highlight.js', 'emoji-images', 'katex')) {
    $target = Join-Path $context "extension\node_modules\$package"
    New-Item -ItemType Directory -Force -Path $target | Out-Null
    $assets = switch ($package) { 'highlight.js' { 'styles' } 'emoji-images' { 'pngs' } 'katex' { 'dist' } }
    $assetTarget = Join-Path $target $assets
    New-Item -ItemType Directory -Force -Path $assetTarget | Out-Null
    Copy-Item -Recurse -Force (Join-Path $source "node_modules\$package\$assets\*") $assetTarget
}
Copy-Item -Force (Join-Path $source 'dist\cli.js') (Join-Path $context 'cli.js')
Copy-Item -Force (Join-Path $PSScriptRoot 'plantuml-1.2026.10.jar') (Join-Path $context 'plantuml.jar')
Copy-Item -Force (Join-Path $PSScriptRoot 'plantumlstyle.iuml') $context
Copy-Item -Recurse -Force (Join-Path $PSScriptRoot 'css\*') (Join-Path $context 'css')
Copy-Item -Recurse -Force (Join-Path $PSScriptRoot 'webfonts\*') (Join-Path $context 'webfonts')
Copy-Item -Force (Join-Path $PSScriptRoot 'Dockerfile'), (Join-Path $PSScriptRoot 'drawio-wrapper'), (Join-Path $PSScriptRoot 'entrypoint.cjs') $context
Write-Host "Prepared image build context: $context"
