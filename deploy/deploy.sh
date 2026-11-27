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

# No chown of the tb_data volume is needed: Docker initialises a fresh named
# volume's ownership from the image's configured USER, so /data comes up owned
# by appuser (1000) already. Verified on a volume 13 days old. If you ever see
# the API unable to write its database, do NOT add a host-side chown -- this
# deploys under rootless Docker, where the host path is subuid-mapped and 1000
# means nothing. Chown through a container instead.

# --force-recreate so a previous failed bring-up doesn't leave containers
# with stale/empty port bindings (seen when the prior run aborted on a port
# conflict before bindings were committed).
docker compose -f "deploy/$COMPOSE_FILE" up -d --force-recreate --remove-orphans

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
