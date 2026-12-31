# Self-Hosted Deployment (`deploy/selfhost`)

## Overview

Root-managed 4-container Docker Compose stack for private self-hosting of `ProjectElumia` behind Tailscale HTTPS (`elumia-db`, `elumia-auth`, `elumia-api`, `elumia-proxy`), with commit-pinned releases, isolated 2-stage Android APK compilation and signing, restricted `sudo` entrypoints, and nightly encrypted `restic` + `rclone` backups.

## Interface

- `[docker-compose.yml]` — Runtime Compose manifest installed into `/etc/elumia/docker-compose.yml`; pins `elumia-api:${ELUMIA_ACTIVE_COMMIT}`, mounts `versions/${ELUMIA_ACTIVE_COMMIT}/web` and `releases`, and binds only `127.0.0.1:${ELUMIA_PROXY_PORT:-8090}`.
- `[Caddyfile]` — Installed into `/etc/elumia/Caddyfile`; routes `/auth/v1/*` to `auth:9999`, `/health` and `/v1/*` to `api:8000`, `/downloads/elumia-latest.apk` to the latest signed APK, and `/*` to the active Web SPA bundle.
- `[Dockerfile.android-builder]` — Installed into `/etc/elumia/Dockerfile.android-builder`; isolated JDK 17, Node 22, and Android SDK 36 builder image with `zipalign` and `apksigner`.
- `[.env.example]`, `[etc/release.conf.example]`, `[etc/backup.conf.example]` — Secret-free templates for `/data/elumia/.env` and `/etc/elumia/*.conf` (`chmod 600`, `root:root`).
- `[etc/common.sh]` — Shared root-owned helper library installed to `/etc/elumia/common.sh` (manifest parity, GitHub CI evaluation, log secret redaction, backup age, and memory checks).
- `[etc/sudoers.elumia-dev]` — Restricted `sudoers` policy (`/etc/sudoers.d/elumia-dev`, `0440`) granting `dev` only `elumia-release`, `elumia-release --apk`, `elumia-status`, and `elumia-status --logs`.
- `[systemd/elumia-backup.service]` & `[systemd/elumia-backup.timer]` — Nightly `03:30` encrypted backup timer with `Persistent=true` boot catch-up.
- `[sbin/elumia-install]` — Root-only installer (`0750`) fetching `origin/main` into `/data/elumia/repo.git`, verifying GitHub CI, showing `diff -ruN` against `/etc/elumia/installed-selfhost`, validating `visudo` and Compose config, and installing `/etc/elumia` and `/usr/local/sbin/elumia-*`.
- `[sbin/elumia-release]` — Root-owned release command (`0755`, detached via `systemd-run` + `flock`): pins `origin/main`, enforces forward-only history, checks GitHub CI, blocks on `deploy/selfhost` drift, builds commit-tagged API/Web (and optional 2-stage signed APK), runs pre-release backup, applies incremental SQL migrations, verifies `/health` + JWKS + Web, auto-rolls back API/Web on failure without auto-restoring the DB, and retains 3 versions.
- `[sbin/elumia-status]` — Read-only status and secret-redacted `--logs` viewer (`0755`), raising a warning whenever the latest backup is missing or older than 48 hours.
- `[sbin/elumia-backup]` & `[sbin/elumia-restore]` — Root-only (`0750`) encrypted `restic` + `rclone` backup (PostgreSQL `auth`/`app`/`elumia_meta` custom dump with owners/ACLs/RLS, roles, `.env`, JWT keys, keystore, `/etc/elumia`, `7d/4w/12m` retention, optional opportunistic secondary-peer sync) and `--verify` / `--full` restore commands.
- `[tests/test-selfhost.sh]` — Self-contained boundary and regression tests for `etc/common.sh` and CLI argument guards.

## Invariants

- Never commit real `.env` or `*.conf` files, LAN/Tailscale IPs, private hostnames, passwords, JWK private keys, rclone tokens, or `.jks` keystores.
- Root scripts never execute files from the repository checkout on the host: `main` code runs only inside unprivileged containers without Docker socket access, and SQL migrations are streamed over `stdin` to `psql`.
- Android APKs compile without keystore access in Stage A (memory-capped) and are signed in a separate `--network=none` Stage B container with zero repository code mounted.
- Never run `supabase/seed.sql`, `db reset`, or automatic database rollback against production; `elumia-auth` enforces `ES256` asymmetric JWT signing (`GOTRUE_JWT_KEYS`) per `ADR-0001`.

## Side Effects

- Manages the 4 runtime containers (`elumia-db`, `elumia-auth`, `elumia-api`, `elumia-proxy`), persistent directories under `/data/elumia` and `/etc/elumia`, and encrypted `restic` snapshots on Google Drive (plus optional opportunistic secondary peer).

## Verification

- `bash deploy/selfhost/tests/test-selfhost.sh` validates syntax, manifest drift detection, CI check evaluation, backup age thresholds, memory checks, and log secret redaction.
- `elumia-status` verifies active release commit, container health, local `/health` probe, backup age (`<= 48h`), and disk/memory headroom.
- `elumia-restore --verify` restores the latest encrypted Google Drive snapshot into an isolated `--network=none` PostgreSQL 17 container and verifies `elumia_api` fail-closed attributes, `FORCE ROW LEVEL SECURITY`, `auth.uid()`, and row counts.
