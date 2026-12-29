# Self-Hosted Deployment (`deploy/selfhost`)

## Overview

Minimal 4-container Docker Compose stack for private self-hosting of `ProjectElumia` behind Tailscale HTTPS (`elumia-db`, `elumia-auth`, `elumia-api`, `elumia-proxy`), plus isolated Dockerized builders for the Web SPA and signed Android release APK.

## Interface

- `[docker-compose.yml]` — 4 runtime containers on bridge network `elumia_net`, binding only `127.0.0.1:${ELUMIA_PROXY_PORT:-8090}` on the host.
- `[Caddyfile]` — Routes `/auth/v1/*` to `auth:9999`, `/health` and `/v1/*` to `api:8000`, and `/*` to static Web SPA files.
- `[.env.example]` — Secret-free environment template (copy to `/data/elumia/.env` with `chmod 600` on the host).
- `[scripts/bootstrap-auth-role.sh]` — Synchronizes `supabase_auth_admin` password before first `elumia-auth` startup.
- `[scripts/apply-migrations.sh]` — Idempotent incremental runner for `supabase/migrations/*.sql` (tracked in `elumia_meta.applied_migrations`) + `elumia_api` password sync.
- `[scripts/backup-db.sh]` — Compressed daily `pg_dump` with 30-day retention.
- `[scripts/build-web.sh]` — Builds `@elumia/api-client` and Expo Web SPA inside `node:22-slim`.
- `[Dockerfile.android-builder]` & `[scripts/build-apk.sh]` — Builds a signed release APK (`com.elumia.app`) inside an isolated Android SDK/JDK 17 container using a persistent release keystore.

## Invariants

- Never commit real `.env` files, LAN/Tailscale IPs, hostnames, passwords, JWK private keys, or `.jks` keystores.
- Never run `supabase/seed.sql` or `db reset` against a live self-hosted database; always apply incremental migrations via `scripts/apply-migrations.sh`.
- `elumia-auth` enforces `ES256` asymmetric JWT signing (`GOTRUE_JWT_KEYS`) matching `ADR-0001`.

## Side Effects

- Starts 4 Docker containers (`elumia-db`, `elumia-auth`, `elumia-api`, `elumia-proxy`) and persists PostgreSQL data, Web SPA assets, keystore, and APKs under `${ELUMIA_DATA_DIR}`.

## Verification

- `docker compose -f deploy/selfhost/docker-compose.yml config` validates the Compose manifest.
- `curl -fsS "${PUBLIC_BASE_URL}/health"` returns `{"status":"ok"}`.
- `curl -fsS "${PUBLIC_BASE_URL}/auth/v1/.well-known/jwks.json"` returns the `ES256` public JWK.
