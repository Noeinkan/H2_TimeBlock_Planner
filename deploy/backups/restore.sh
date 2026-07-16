#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: restore.sh <backup.sql>"
  exit 1
fi

BACKUP_FILE="$1"
DB_PATH="${DB_PATH:-/data/db.sqlite}"
TMP_IN_CONTAINER="/tmp/tb-restore-$(date +%s).sqlite3"
TMP_HOST="$(mktemp /tmp/tb-restore-XXXXXX.py)"

if [[ ! -f "$BACKUP_FILE" ]]; then
  echo "File not found: $BACKUP_FILE"
  exit 1
fi

cat > "$TMP_HOST" <<'PY'
import sqlite3, sys
src, dst = sys.argv[1], sys.argv[2]
src_con = sqlite3.connect(src)
dst_con = sqlite3.connect(dst)
try:
    src_con.backup(dst_con)
finally:
    dst_con.close()
    src_con.close()
PY

if CONTAINER=$(docker ps --format '{{.Names}}' | grep -E '^(.*[-_])?api(-1)?$' | head -1) && [[ -n "$CONTAINER" ]]; then
  docker cp "$BACKUP_FILE" "$CONTAINER:$TMP_IN_CONTAINER"
  docker cp "$TMP_HOST" "$CONTAINER:/tmp/tb_restore.py"
  docker exec -u root "$CONTAINER" chmod 644 /tmp/tb_restore.py
  # Stop the API so the DB isn't being written to during the swap.
  docker compose -f /opt/tb/deploy/docker-compose.behind-proxy.yml stop api 2>/dev/null \
    || docker stop "$CONTAINER" >/dev/null
  docker exec "$CONTAINER" python3 /tmp/tb_restore.py "$TMP_IN_CONTAINER" "$DB_PATH"
  docker exec -u root "$CONTAINER" rm -f "$TMP_IN_CONTAINER" /tmp/tb_restore.py
  docker start "$CONTAINER" >/dev/null
elif [[ -f "$DB_PATH" ]]; then
  python3 "$TMP_HOST" "$BACKUP_FILE" "$DB_PATH"
else
  echo "ERROR: API container not running and DB_PATH ($DB_PATH) not present on host." >&2
  rm -f "$TMP_HOST"
  exit 1
fi

rm -f "$TMP_HOST"
echo "Restored from $BACKUP_FILE"
