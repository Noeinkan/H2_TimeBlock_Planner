$ErrorActionPreference = 'Stop'

if (-not $env:VPS_HOST) { throw 'Set $env:VPS_HOST (e.g. root@your.vps.ip) — not stored in this repo' }
if (-not $env:VPS_DIR)  { $env:VPS_DIR = '/opt/tb' }

$localScript = Join-Path $PSScriptRoot 'rotate-prod-admin.sh'
$remotePath  = '/tmp/rotate-prod-admin.sh'

# Normalize CRLF -> LF so bash on the VPS doesn't choke on `set -euo pipefail`.
$content = [System.IO.File]::ReadAllText($localScript) -replace "`r`n", "`n"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText("$env:TEMP\rotate-prod-admin.sh", $content, $utf8NoBom)

scp -o StrictHostKeyChecking=accept-new "$env:TEMP\rotate-prod-admin.sh" "${env:VPS_HOST}:$remotePath"

# Build the remote command as a single LF-only string (no embedded CRLF).
# Compose env_file (.env in the repo root) is loaded by docker compose, so
# ADMIN_USERNAME / ADMIN_PASSWORD are already in the container env. We
# re-source /opt/tb/.env inside the container as a belt-and-braces fallback.
$remoteCmd = "set -e; cd ${env:VPS_DIR}; docker compose -f deploy/docker-compose.behind-proxy.yml cp $remotePath api:/tmp/rotate-prod-admin.sh; docker compose -f deploy/docker-compose.behind-proxy.yml exec -T api bash -lc 'set -a; source /opt/tb/.env; set +a; bash /tmp/rotate-prod-admin.sh'; docker compose -f deploy/docker-compose.behind-proxy.yml exec -T api rm -f /tmp/rotate-prod-admin.sh; rm -f $remotePath"

$utf8 = New-Object System.Text.UTF8Encoding($false)
$bytes = $utf8.GetBytes($remoteCmd)
$remoteCmdLf = $utf8.GetString($bytes).Replace("`r`n", "`n")

ssh -o StrictHostKeyChecking=accept-new $env:VPS_HOST $remoteCmdLf