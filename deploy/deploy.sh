#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="${REPO_DIR:-/opt/tb}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.behind-proxy.yml}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/tb}"
LOG_FILE="${LOG_FILE:-/var/log/tb-deploy.log}"

if [[ -f /etc/tb/deploy.env ]]; then
  # shellcheck disable=SC1091
  source /etc/tb/deploy.env
fi

if [[ -f "$REPO_DIR/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$REPO_DIR/.env"
  set +a
fi

exec > >(tee -a "$LOG_FILE") 2>&1
echo "=== Deploy started $(date -Iseconds) ==="

cd "$REPO_DIR"

if [[ -d .git ]]; then
  git fetch origin
  git reset --hard origin/main
fi

bash deploy/backups/backup.sh pre-deploy || true

docker compose -f "deploy/$COMPOSE_FILE" build --pull
# --force-recreate so a previous failed bring-up doesn't leave containers
# with stale/empty port bindings (seen when the prior run aborted on a port
# conflict before bindings were committed).
docker compose -f "deploy/$COMPOSE_FILE" up -d --force-recreate --remove-orphans

# Ensure named volumes are owned by the in-container app user (UID 1000).
# Docker creates volume mountpoints as root on the host, which prevents
# the API (running as appuser) from writing its SQLite database.
VOLUME_MP=$(docker compose -f "deploy/$COMPOSE_FILE" volume inspect deploy_tb_data --format '{{ .Mountpoint }}' 2>/dev/null || true)
if [[ -n "$VOLUME_MP" && -d "$VOLUME_MP" ]]; then
  chown -R 1000:1000 "$VOLUME_MP"
fi

for i in $(seq 1 30); do
  if docker compose -f "deploy/$COMPOSE_FILE" exec -T api curl -fsS http://localhost:8000/api/healthz >/dev/null 2>&1 \
    && wget -qO- http://127.0.0.1:8090/healthz >/dev/null 2>&1; then
    echo "Healthchecks passed"
    break
  fi
  sleep 2
done

docker image prune -f
docker compose -f "deploy/$COMPOSE_FILE" ps
echo "=== Deploy finished $(date -Iseconds) ==="
