#!/usr/bin/env bash
# Local one-shot deploy: commit + push from this machine, then ssh to the VPS
# and run deploy/deploy.sh there. Usage: bash deploy.sh ["commit message"]

set -euo pipefail

: "${VPS_HOST:?set VPS_HOST (e.g. root@your.vps.ip) — not stored in this repo}"
VPS_DIR="${VPS_DIR:-/opt/tb}"
MSG="${1:-deploy: $(date -Iseconds)}"

cd "$(dirname "$0")"

if [[ -n "$(git status --porcelain)" ]]; then
  git add -A
  git commit -m "$MSG"
fi

git push origin main

ssh -o StrictHostKeyChecking=accept-new "$VPS_HOST" "cd $VPS_DIR && bash deploy/deploy.sh"
