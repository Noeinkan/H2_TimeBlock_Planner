#!/usr/bin/env bash
set -euo pipefail
REPO_DIR="${REPO_DIR:-/opt/tb}"
cd "$REPO_DIR"

cp -a .env ".env.bak.$(date +%s)"

if grep -q '^ADMIN_USERNAME=' .env; then
  sed -i 's|^ADMIN_USERNAME=.*|ADMIN_USERNAME=admin|' .env
else
  printf '%s\n' 'ADMIN_USERNAME=admin' >> .env
fi

if grep -q '^ADMIN_PASSWORD=' .env; then
  sed -i "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=__PW__|" .env
else
  printf 'ADMIN_PASSWORD=%s\n' '__PW__' >> .env
fi

grep -E '^(ADMIN_USERNAME|ADMIN_PASSWORD)=' .env
bash deploy/deploy.sh