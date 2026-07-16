#!/usr/bin/env bash
cd /opt/tb
echo "--- INSPECT WEB ---"
docker inspect deploy-web-1 --format '{{json .NetworkSettings.Ports}}'
echo
echo "--- FORCE RECREATE ---"
docker compose -f deploy/docker-compose.behind-proxy.yml up -d --force-recreate --remove-orphans
sleep 6
echo
echo "--- DOCKER PS AFTER ---"
docker ps --no-trunc
echo
echo "--- HOST LISTEN ---"
ss -tlnp | grep -E ':8090' || echo "no host listener on 8090"
echo
echo "--- HOST FETCH ---"
curl -fsS --max-time 5 http://127.0.0.1:8090/healthz
echo
curl -fsS --max-time 5 http://127.0.0.1:8090/ | head -10