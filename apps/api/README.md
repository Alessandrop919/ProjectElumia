# api (`apps/api`)

## Overview

Python 3.13 / FastAPI backend workspace managed with `uv` (`pyproject.toml`, `.python-version`), implementing the ASGI service (`GET /health`, `GET /v1/me`, `PUT /v1/me/profile` with DiceBear `9.x` PNG avatar allowlist validation and Space Theme preferences, `/v1/exercises` CRUD, `/v1/workouts` CRUD, duplication, and weekly summary, `/v1/workout-templates` CRUD with derived weight suggestions, and the `US-0014` / `US-0019` Samsung Health import: health consent, exercise CSV import, chunked full-archive import across CSV categories and per-record JSON files, imported-data deletion, External Activity detail, and a merged `/v1/activity-history`) with async `ES256` JWKS verification, transaction-scoped PostgreSQL RLS via `psycopg_pool`, canonical `ErrorResponse` envelopes, and deterministic OpenAPI 3.1 export per [ADR-0001](../../docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md). Area rules live in [AGENTS.md](./AGENTS.md) and root [../../AGENTS.md](../../AGENTS.md).

## Interface

- `[pyproject.toml]` — Package `api` (`requires-python = ">=3.13"`, `uv_build` backend), runtime/dev dependency declarations, FastAPI entrypoint (`api.main:app`), and Pytest config (`asyncio_mode = "auto"`, `testpaths = ["tests"]`).
- `[.python-version]` — Pins Python `3.13`.
- `[.env.example]` — Local environment template (`DATABASE_URL`, `TEST_ADMIN_DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE`, `JWKS_CACHE_TTL_SECONDS`, `CORS_ORIGINS`).
- `[scripts/export_openapi.py]` — CLI (`--output`, `--check`) exporting `app.openapi()` deterministically to `packages/api-client/openapi.json` without `.env` variables.
- `src`: [./src/README.md](./src/README.md) — Installable `api` package (`src/api/`).
- `tests`: [./tests/README.md](./tests/README.md) — Pytest unit and local Supabase RLS integration suite.
- Endpoint-level behavior is documented in the package contract: [./src/api/README.md](./src/api/README.md).

## Invariants

- **Auth & RLS boundary (`ADR-0001`):** Strict Pydantic input validation (`extra="forbid"`), `ES256`-only JWKS verification prior to DB checkout, fail-closed transaction-scoped RLS (`elumia_api` -> `SET LOCAL ROLE authenticated`), and redacted `Authorization` headers in unhandled-exception logs.
- **Ownership & derived data:** catalog exercises are read-only through the API; personal records (`is_pr`, `pr_count`), a template's `last_used_at`, and its `suggested_weight_kg` values are derived at read time and never stored; a session can record its origin template only at creation.
- **Zero-env OpenAPI export:** Importing `api.main:app` reads only `CorsSettings` (`cors_origins = []` default); `Settings`, `JWKSClient`, and `AsyncConnectionPool` initialize lazily in ASGI `lifespan`.
- **Health data archive (`ADR-0003`):** imported Samsung Health rows (and per-record JSON `files`) are stored per user (`app.health_records` with a lossless JSONB `payload`, with `com.samsung.shealth.exercise` projected into `app.external_activities`); every statement runs under RLS with an extra explicit owner filter, import requires a stored consent (`403` `health_consent_required` otherwise), chunked archive imports track one active `generation` per user in `app.health_archive_imports` (`409` `import_superseded` when replaced or deleted), and `DELETE /v1/health/data` removes the archive, projections, import timestamp, and active generation but keeps the consent. Import errors carry only reason codes, line numbers, and column names, never cell or file values; External Activities never affect workout streaks, records, or the weekly summary.
- **No backend avatar proxying:** DiceBear `9.x` PNG URLs are validated and canonically reconstructed locally without outbound HTTP calls to `api.dicebear.com`.
- **Governance:** Managed exclusively via `uv` (`pyproject.toml` / `uv.lock`) per [AGENTS.md](./AGENTS.md) and [../../AGENTS.md](../../AGENTS.md).

## Side Effects

- **Network:** During ASGI lifespan, fetches JWKS from `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` via `httpx.AsyncClient` and connects to PostgreSQL via `DATABASE_URL` (`psycopg_pool.AsyncConnectionPool`, `prepare_threshold=None`, `statement_timeout=5000`).
- **Database writes:** `PUT /v1/health/consent`, `POST /v1/health/samsung-health/exercise-imports`, `POST /v1/health/samsung-health/archive-imports` (`start`, `/{generation}/chunks`, `/{generation}/complete`), and `DELETE /v1/health/data` write `app.health_data_consents`, `app.health_records`, `app.external_activities`, `app.health_data_imports`, and `app.health_archive_imports` inside the request transaction; imports and deletes serialize per user through a transaction-scoped advisory lock.
- **Filesystem:** `scripts/export_openapi.py` (without `--check`) writes `packages/api-client/openapi.json` (UTF-8, LF).

## Verification

From `apps/api/`:
- `uv run ruff check`
- `uv run pytest -rs` (runs unit tests plus `test_rls_integration.py` when local Supabase PostgreSQL on `127.0.0.1:54322` is reachable; `-rs` reports any skips truthfully)
- `uv run python scripts/export_openapi.py --check`
