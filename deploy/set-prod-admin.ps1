$ErrorActionPreference = 'Stop'

if (-not $env:VPS_HOST) { throw 'Set $env:VPS_HOST (e.g. root@your.vps.ip) — not stored in this repo' }
if (-not $env:VPS_DIR)  { $env:VPS_DIR = '/opt/tb' }

$newPassword = -join ((48..57 + 65..90 + 97..122 + @(33,35,36,37,42,43,45,46,63,64,95)) |
  Get-Random -Count 24)

Write-Host "New admin password (save this somewhere safe): $newPassword" -ForegroundColor Cyan

$templateScript = Join-Path $PSScriptRoot 'set-prod-admin.sh'
$renderedScript = Join-Path $env:TEMP 'tb-set-prod-admin.sh'

$content = [System.IO.File]::ReadAllText($templateScript)
$content = $content.Replace("`r`n", "`n").Replace('__PW__', $newPassword)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($renderedScript, $content, $utf8NoBom)

scp -o StrictHostKeyChecking=accept-new $renderedScript "${env:VPS_HOST}:/tmp/tb-set-prod-admin.sh"
ssh -o StrictHostKeyChecking=accept-new $env:VPS_HOST 'bash /tmp/tb-set-prod-admin.sh; rc=$?; rm -f /tmp/tb-set-prod-admin.sh; exit $rc'