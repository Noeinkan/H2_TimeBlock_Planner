#!/usr/bin/env bash
echo "=== /healthz ==="
curl -fsS --max-time 5 http://127.0.0.1:8090/healthz
echo
echo "=== /api/healthz via web proxy ==="
curl -fsS --max-time 5 http://127.0.0.1:8090/api/healthz
echo
echo "=== /api/healthz direct from api container ==="
docker exec deploy-api-1 curl -fsS --max-time 5 http://localhost:8000/api/healthz
echo
echo "=== / HTML ==="
curl -fsS --max-time 5 http://127.0.0.1:8090/ | head -10
echo
echo "=== Docker ps ==="
docker ps --format 'table {{.Names}}	{{.Status}}	{{.Ports}}'
echo
echo "=== Admin user seeded? ==="
docker exec deploy-api-1 ls -la /data/
docker exec deploy-api-1 sqlite3 /data/db.sqlite "SELECT username FROM user LIMIT 5;" 2>&1 || echo "sqlite3 not in container, can't query directly"