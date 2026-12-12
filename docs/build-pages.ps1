# Prepare the exact static files approved for GitHub Pages.
[CmdletBinding()]
param([Parameter(Mandatory)][string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$site = New-Item -ItemType Directory -Path $OutputDirectory
New-Item -ItemType Directory -Path (Join-Path $site.FullName 'docs'), (Join-Path $site.FullName 'assets') | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'docs/index.html') -Destination (Join-Path $site.FullName 'docs/index.html')
Copy-Item -LiteralPath (Join-Path $root 'ai_sales_desk.html') -Destination $site.FullName
foreach ($asset in 'hsl-logo.png', 'hsl-social-preview.png', 'demo-desk.png', 'offline-demo.mp4') {
    Copy-Item -LiteralPath (Join-Path $root "assets/$asset") -Destination (Join-Path $site.FullName "assets/$asset")
}
Set-Content -LiteralPath (Join-Path $site.FullName 'index.html') -Value '<!doctype html><html lang="en"><meta charset="utf-8"><title>AI Sales Desk</title><meta http-equiv="refresh" content="0; url=docs/"><a href="docs/">Open the AI Sales Desk showcase</a></html>'
New-Item -ItemType File -Path (Join-Path $site.FullName '.nojekyll') | Out-Null
