#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="${REPO_DIR:-/opt/tb}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.behind-proxy.yml}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/tb}"
LOG_FILE="${LOG_FILE:-/var/log/tb-deploy.log}"
EXPECTED_REVISION="${1:-}"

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

touch "$LOG_FILE"
exec > >(tee -a "$LOG_FILE") 2>&1
echo "=== Deploy started $(date -Iseconds) ==="

cd "$REPO_DIR"

exec 9>"$(git rev-parse --git-path tb-deploy.lock)"
flock -n 9 || { echo 'Another deploy is running.' >&2; exit 1; }
case "$(git remote get-url origin)" in
  https://github.com/*|git@github.com:*|ssh://git@github.com/*) ;;
  *) echo 'The production origin must point to GitHub.' >&2; exit 1 ;;
esac
git fetch origin refs/heads/main
revision=$(git rev-parse FETCH_HEAD)
if [[ -n "$EXPECTED_REVISION" && "$revision" != "$EXPECTED_REVISION" ]]; then
  echo "GitHub main moved to $revision. Run the deploy again." >&2
  exit 1
fi
if [[ "$(git branch --show-current)" != main ]] ||
   [[ -n "$(git status --porcelain --untracked-files=no)" ]] ||
   ! git merge-base --is-ancestor HEAD "$revision"; then
  echo 'The production checkout must be a clean main that can fast-forward to GitHub.' >&2
  exit 1
fi
git merge --ff-only "$revision"

if [[ "$COMPOSE_FILE" == docker-compose.behind-proxy.yml ]]; then
  bash deploy/edge/publish.sh --check
fi

api_container=$(docker compose -f "deploy/$COMPOSE_FILE" ps -q api)
if [[ -n "$api_container" ]]; then
  BACKUP_DIR="$BACKUP_DIR" COMPOSE_FILE="$COMPOSE_FILE" bash deploy/backups/backup.sh pre-deploy
fi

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
    && docker compose -f "deploy/$COMPOSE_FILE" exec -T web wget -qO- --timeout=5 http://127.0.0.1:8080/healthz >/dev/null 2>&1; then
    if [[ "$COMPOSE_FILE" == docker-compose.behind-proxy.yml ]]; then
      bash deploy/edge/publish.sh
    fi
    echo "Healthchecks passed"
    docker compose -f "deploy/$COMPOSE_FILE" ps
    echo "=== Deployed $revision at $(date -Iseconds) ==="
    exit 0
  fi
  sleep 2
done

docker compose -f "deploy/$COMPOSE_FILE" ps
echo 'Deploy failed health checks.' >&2
exit 1
