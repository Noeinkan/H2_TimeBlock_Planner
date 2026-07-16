#!/usr/bin/env bash
echo "=== Reverse proxy detection ==="
echo "Listening on :80 / :443:"
ss -tlnp 2>/dev/null | grep -E ':80 |:443 ' || netstat -tlnp 2>/dev/null | grep -E ':80 |:443 ' || echo "(ss/netstat unavailable)"
echo ""
for cmd in "nginx -v" "caddy version" "traefik version"; do
  if out=$($cmd 2>&1); then
    echo "$cmd: $out"
  fi
done
