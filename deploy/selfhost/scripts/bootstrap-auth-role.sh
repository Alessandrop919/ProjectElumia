#!/usr/bin/env bash
set -euo pipefail

ENV_FILE="${1:-/data/elumia/.env}"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing env file: $ENV_FILE" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

echo "Ensuring supabase_auth_admin role password is synchronized..."
docker exec -i -e AUTH_PW="$POSTGRES_PASSWORD" elumia-db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres <<'SQL'
\getenv auth_pw AUTH_PW
ALTER ROLE supabase_auth_admin WITH PASSWORD :'auth_pw';
SQL
echo "supabase_auth_admin role ready."
