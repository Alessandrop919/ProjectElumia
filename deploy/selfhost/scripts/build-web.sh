#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
ENV_FILE="${1:-/data/elumia/.env}"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Missing env file: $ENV_FILE" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

DATA_DIR="${ELUMIA_DATA_DIR:-/data/elumia}"
WEB_OUT="$DATA_DIR/web"
CACHE_DIR="$DATA_DIR/build-cache"
mkdir -p "$WEB_OUT" "$CACHE_DIR/pnpm-store"

echo "Building ProjectElumia Web SPA inside node:22-slim..."
docker run --rm \
  -v "$REPO_ROOT:/src:ro" \
  -v "$WEB_OUT:/out" \
  -v "$CACHE_DIR/pnpm-store:/pnpm-store" \
  -e EXPO_PUBLIC_SUPABASE_URL="$PUBLIC_BASE_URL" \
  -e EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY" \
  -e EXPO_PUBLIC_API_BASE_URL="$PUBLIC_BASE_URL" \
  -e CI=1 \
  node:22-slim bash -euo pipefail -c '
    corepack enable
    mkdir -p /work
    cp -a /src/package.json /src/pnpm-lock.yaml /src/pnpm-workspace.yaml /work/
    mkdir -p /work/packages /work/apps
    cp -a /src/packages/api-client /work/packages/api-client
    cp -a /src/apps/mobile /work/apps/mobile
    cd /work
    pnpm config set store-dir /pnpm-store
    pnpm install --frozen-lockfile --filter @elumia/api-client --filter mobile
    pnpm --filter @elumia/api-client run build
    cd /work/apps/mobile
    npx --no-install expo export --platform web --output-dir /tmp/web-dist
    rm -rf /out/*
    cp -a /tmp/web-dist/. /out/
  '

echo "Web SPA deployed to $WEB_OUT"
