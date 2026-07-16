#!/usr/bin/env bash
set +e
echo "--- BEFORE ---"
ps -ef | grep -E 'caddy' | grep -v grep
echo "--- KILLING ---"
pkill -f caddy
sleep 2
echo "--- PORT 8090 ---"
ss -tlnp | grep -E ':8090' || echo "port 8090 free"
echo "--- DOCKER UP ---"
cd /opt/tb
docker compose -f deploy/docker-compose.behind-proxy.yml up -d --remove-orphans
echo "--- PS ---"
sleep 5
docker compose -f deploy/docker-compose.behind-proxy.yml ps
echo "--- HEALTH ---"
for i in 1 2 3 4 5 6 7 8 9 10; do
  if wget -qO- --timeout=2 http://127.0.0.1:8090/healthz >/dev/null 2>&1; then
    echo "web healthy after ${i} tries"
    break
  fi
  sleep 2
done
echo "--- WEB /healthz ---"
wget -qO- --timeout=3 http://127.0.0.1:8090/healthz
echo
echo "--- INDEX ---"
wget -qO- --timeout=3 http://127.0.0.1:8090/ | head -20