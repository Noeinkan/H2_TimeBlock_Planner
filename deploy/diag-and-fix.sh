#!/usr/bin/env bash
# Diagnose why http://<vps-host>:8090 is refused and apply the fix.
# (Port was 8080; moved to 8090 because 8080 is used by another tool on the VPS.)
# Run on the VPS as root. Safe to re-run.

set +e
cd /opt/tb

echo "=== 1. CURRENT REPO STATE ==="
git --no-pager log --oneline -3
git status --short
echo "compose port mapping:"
grep -A1 'web:' deploy/docker-compose.behind-proxy.yml | grep -A1 'build:' | tail -1
grep -A2 'ports:' deploy/docker-compose.behind-proxy.yml | tail -3

echo
echo "=== 2. UFW (host firewall) ==="
sudo ufw status 2>&1 | head -20
echo
echo "ensure 8090/tcp open..."
sudo ufw allow 8090/tcp 2>&1
sudo ufw reload 2>&1

echo
echo "=== 3. CONTAINER STATE ==="
docker compose -f deploy/docker-compose.behind-proxy.yml ps
echo
echo "port mapping of deploy-web-1:"
docker port deploy-web-1 2>&1

echo
echo "=== 4. WHO IS LISTENING ON 8090 ON THE HOST ==="
ss -tlnp 2>/dev/null | grep -E ':8090' || echo "(no host listener on 8090)"

echo
echo "=== 5. IS THE WEB CONTAINER ACTUALLY UP INTERNALLY? ==="
docker exec deploy-web-1 wget -qO- --timeout=3 http://localhost:8080/healthz 2>&1
echo

echo
echo "=== 6. FIX: pull latest + force-recreate web ==="
git pull --rebase --autostash origin main
docker compose -f deploy/docker-compose.behind-proxy.yml up -d --force-recreate --remove-orphans web
sleep 6

echo
echo "=== 7. AFTER FIX ==="
docker compose -f deploy/docker-compose.behind-proxy.yml ps
echo
docker port deploy-web-1 2>&1
echo
ss -tlnp 2>/dev/null | grep -E ':8090' || echo "(no host listener on 8090)"
echo
curl -fsS --max-time 5 http://127.0.0.1:8090/healthz
echo

echo
echo "=== 8. PUBLIC CHECK (from this VPS, hitting its own public IP) ==="
curl -fsS --max-time 5 http://<vps-host>:8090/healthz 2>&1 || echo "(refused at public IP — see notes below)"

echo
echo "=== NOTES ==="
echo "If step 8 says 'refused' but step 4 shows docker-proxy on 0.0.0.0:8090,"
echo "then the Hetzner CLOUD firewall is blocking. Open console.hetzner.cloud"
echo "-> your server -> Firewalls -> add inbound TCP 8090 from 0.0.0.0/0."