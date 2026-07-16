#!/usr/bin/env bash
ss -tlnp | grep -E ':8090|:8000' || echo "no listeners on 8090/8000"
echo "---"
docker ps --format "table {{.Names}}	{{.Status}}	{{.Ports}}"
echo "---"
curl -fsS --max-time 3 http://localhost:8000/api/healthz 2>&1 || echo "api /api/healthz failed"
echo
wget -qO- --timeout=3 http://127.0.0.1:8090/healthz 2>&1 || echo "web /healthz failed"