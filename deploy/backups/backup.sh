#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/tb}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
DB_PATH="${DB_PATH:-/data/db.sqlite}"
PREFIX="${1:-}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.behind-proxy.yml}"

mkdir -p "$BACKUP_DIR"
STAMP=$(date +%Y-%m-%d)
STAMP_TS=$(date +%Y-%m-%d-%H%M%S)
FILE="$BACKUP_DIR/${PREFIX}${PREFIX:+-}${STAMP}.sql"
TMP_IN_CONTAINER="/tmp/tb-backup-${STAMP_TS}.sqlite3"
TMP_HOST="$(mktemp /tmp/tb-backup-XXXXXX.py)"

# The API container has Python but not the sqlite3 CLI, so we run the
# online backup via Python's sqlite3 module (safe under WAL), write to a
# path inside the container, then `docker cp` it out to the host.
cat > "$TMP_HOST" <<'PY'
import sqlite3, sys
src, dst = sys.argv[1], sys.argv[2]
src_con = sqlite3.connect(src)
with src_con:
    src_con.execute("PRAGMA wal_checkpoint(TRUNCATE)")
dst_con = sqlite3.connect(dst)
try:
    src_con.backup(dst_con)
finally:
    dst_con.close()
    src_con.close()
PY

if CONTAINER=$(docker compose -f "$SCRIPT_DIR/../$COMPOSE_FILE" ps -q api) && [[ -n "$CONTAINER" ]]; then
  docker cp "$TMP_HOST" "$CONTAINER:/tmp/tb_backup.py"
  docker exec -u root "$CONTAINER" chmod 644 /tmp/tb_backup.py
  docker exec "$CONTAINER" python3 /tmp/tb_backup.py "$DB_PATH" "$TMP_IN_CONTAINER"
  docker cp "$CONTAINER:$TMP_IN_CONTAINER" "$FILE"
  docker exec -u root "$CONTAINER" rm -f "$TMP_IN_CONTAINER" /tmp/tb_backup.py
elif [[ -f "$DB_PATH" ]]; then
  python3 "$TMP_HOST" "$DB_PATH" "$TMP_IN_CONTAINER"
  cp "$TMP_IN_CONTAINER" "$FILE"
  rm -f "$TMP_IN_CONTAINER"
else
  echo "ERROR: API container not running and DB_PATH ($DB_PATH) not present on host." >&2
  rm -f "$TMP_HOST"
  exit 1
fi

rm -f "$TMP_HOST"
find "$BACKUP_DIR" -name '*.sql' -mtime +"$RETENTION_DAYS" -delete
echo "Backup written to $FILE"
echo "Size: $(stat -c%s "$FILE" 2>/dev/null || stat -f%z "$FILE") bytes"
