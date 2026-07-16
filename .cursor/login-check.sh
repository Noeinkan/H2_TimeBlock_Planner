#!/usr/bin/env bash
set -e
# Credentials come from the environment so they are never committed:
#   ADMIN_USERNAME=admin ADMIN_PASSWORD=... bash .cursor/login-check.sh
: "${ADMIN_USERNAME:=admin}"
: "${ADMIN_PASSWORD:?set ADMIN_PASSWORD (do not hardcode it in this file)}"
echo "--- /api/auth/login response ---"
curl -sS -o /tmp/login-body.txt -w "HTTP_STATUS:%{http_code}\n" \
  -X POST http://127.0.0.1:8090/api/auth/login \
  -H 'Content-Type: application/json' \
  --data-raw "$(printf '{"username":"%s","password":"%s"}' "$ADMIN_USERNAME" "$ADMIN_PASSWORD")"
echo "--- body ---"
cat /tmp/login-body.txt || true
echo
