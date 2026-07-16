#!/usr/bin/env bash
set -euo pipefail
cd /opt/tb
cp .env.example .env
set -a
# shellcheck disable=SC1091
source /etc/tb/deploy.env
set +a
sed -i "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=${ADMIN_PASSWORD}|" .env
sed -i "s|^COOKIE_SECURE=.*|COOKIE_SECURE=${COOKIE_SECURE}|" .env
chmod 600 .env
echo "---.env---"
cat .env