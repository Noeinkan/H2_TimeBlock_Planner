#!/usr/bin/env bash
echo "--- DOCKER PS (full) ---"
docker ps --no-trunc
echo
echo "--- WEB PORTS ---"
docker port deploy-web-1 2>&1 || echo "no port mapping"
echo
echo "--- WEB LOGS ---"
docker logs --tail=50 deploy-web-1 2>&1
echo
echo "--- WEB PROCESSES ---"
docker top deploy-web-1 2>&1
echo
echo "--- CURL INSIDE WEB ---"
docker exec deploy-web-1 wget -qO- --timeout=3 http://localhost:8080/healthz
echo
echo "--- HOST NETWORK ---"
ss -tlnp | grep -E '8090|8000' || echo "no host listeners on 8090/8000"
echo
echo "--- HEALTHCHECK ---"
docker inspect --format='{{json .State.Health}}' deploy-web-1