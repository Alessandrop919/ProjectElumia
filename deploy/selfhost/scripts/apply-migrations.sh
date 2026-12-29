#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
MIGRATIONS_DIR="$REPO_ROOT/supabase/migrations"
ENV_FILE="${1:-/data/elumia/.env}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing env file: $ENV_FILE" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

echo "Ensuring migration tracking table exists..."
docker exec -i elumia-db psql -v ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
CREATE SCHEMA IF NOT EXISTS elumia_meta;
CREATE TABLE IF NOT EXISTS elumia_meta.applied_migrations (
  filename TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
SQL

shopt -s nullglob
migration_files=("$MIGRATIONS_DIR"/*.sql)
IFS=$'\n' sorted_files=($(sort <<<"${migration_files[*]}"))
unset IFS

applied_count=0
for filepath in "${sorted_files[@]}"; do
  filename="$(basename "$filepath")"
  already="$(docker exec -i elumia-db psql -v ON_ERROR_STOP=1 -tA -U postgres -d postgres \
    -v fname="$filename" <<< "SELECT 1 FROM elumia_meta.applied_migrations WHERE filename = :'fname';")"

  if [[ "$already" == "1" ]]; then
    echo "  [skip] $filename"
    continue
  fi

  echo "  [apply] $filename"
  {
    echo "BEGIN;"
    cat "$filepath"
    echo ""
    printf "INSERT INTO elumia_meta.applied_migrations (filename) VALUES ('%s');\n" "${filename//\'/\'\'}"
    echo "COMMIT;"
  } | docker exec -i elumia-db psql -v ON_ERROR_STOP=1 -U postgres -d postgres

  applied_count=$((applied_count + 1))
done

echo "Synchronizing elumia_api role password..."
docker exec -i -e API_PW="$ELUMIA_API_DB_PASSWORD" elumia-db psql -v ON_ERROR_STOP=1 -U postgres -d postgres <<'SQL'
\getenv api_pw API_PW
ALTER ROLE elumia_api WITH PASSWORD :'api_pw';
SQL

echo "Migrations complete ($applied_count newly applied)."
