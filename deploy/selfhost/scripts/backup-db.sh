#!/usr/bin/env bash
set -euo pipefail
umask 077

BACKUP_DIR="${1:-/data/backups/elumia}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
mkdir -p "$BACKUP_DIR"

STAMP="$(date -u +%Y%m%d-%H%M%S)"
TARGET="$BACKUP_DIR/elumia-${STAMP}.sql.gz"
TMP_TARGET="${TARGET}.tmp"
trap 'rm -f "$TMP_TARGET"' EXIT

docker exec elumia-db pg_dump -U postgres -d postgres --format=plain --no-owner --no-acl \
  | gzip -9 > "$TMP_TARGET"

if ! gzip -t "$TMP_TARGET" || [[ "$(gzip -dc "$TMP_TARGET" | head -c 1 | wc -c)" -eq 0 ]]; then
  echo "Backup failed: invalid or empty dump produced." >&2
  exit 1
fi

mv "$TMP_TARGET" "$TARGET"
chmod 600 "$TARGET"

find "$BACKUP_DIR" -maxdepth 1 -type f -name 'elumia-*.sql.gz' -mtime +"$RETENTION_DAYS" -delete
echo "Backup written: $TARGET ($(du -h "$TARGET" | cut -f1))"
