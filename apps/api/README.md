# api (`apps/api`)

## Overview

Python 3.13 / FastAPI backend (`uv`, `pyproject.toml`, `.python-version`), serving `/health`, `/v1/me`, `/v1/exercises`, `/v1/workouts`, `/v1/workout-templates`, `/v1/health`, `/v1/external-activities`, and `/v1/activity-history` with `ES256` JWKS auth, transaction-scoped RLS (`psycopg_pool`), canonical `ErrorResponse` envelopes, and deterministic OpenAPI 3.1 export per [ADR-0001](../../docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) and [ADR-0003](../../docs/architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md). See [AGENTS.md](./AGENTS.md) and [../../AGENTS.md](../../AGENTS.md).

## Interface

- `[pyproject.toml]` — `api` package (`>=3.13`, `uv_build`), deps, `api.main:app` entrypoint, Pytest `asyncio_mode = "auto"`.
- `[.python-version]` — Python `3.13`.
- `[.env.example]` — Env template (`DATABASE_URL`, `TEST_ADMIN_DATABASE_URL`, `SUPABASE_*`, `JWKS_CACHE_TTL_SECONDS`, `CORS_ORIGINS`).
- `[scripts/export_openapi.py]` — `--output` / `--check` OpenAPI export to `packages/api-client/openapi.json` without `.env`.
- `src`: [./src/README.md](./src/README.md) — `uv_build` package container (`src/api/`).
- `tests`: [./tests/README.md](./tests/README.md) — Pytest unit and local Supabase RLS suite.
- Package contract: [./src/api/README.md](./src/api/README.md).

## Invariants

- **Auth & RLS (`ADR-0001`):** `extra="forbid"` Pydantic validation, `ES256`-only JWKS verification before DB checkout, fail-closed transaction-scoped RLS (`elumia_api` -> `SET LOCAL ROLE authenticated`), redacted auth headers in error logs.
- **Ownership & derivations:** Catalog exercises are read-only; PRs (`is_pr`, `pr_count`), template `last_used_at`, and `suggested_weight_kg` are derived at read time; session `template_id` is captured only at creation.
- **Zero-env OpenAPI export:** Importing `api.main:app` reads only `CorsSettings` (`cors_origins=[]`); `Settings`, `JWKSClient`, and `AsyncConnectionPool` init lazily in `lifespan`.
- **Health archive (`ADR-0003`):** Per-user RLS + explicit owner filter (`app.health_records` JSONB `payload`, `app.external_activities` projection); consent required before import (`403` `health_consent_required`); active `generation` enforced (`409` `import_superseded`); `DELETE /v1/health/data` keeps consent; errors never expose cell/file values; External Activities never affect streaks, PRs, or weekly summary.
- **No avatar proxying:** DiceBear `9.x` PNG URLs validate and reconstruct locally without `api.dicebear.com` requests.
- **Governance:** `uv` only (`pyproject.toml`, `uv.lock`).

## Side Effects

- **Network:** `lifespan` fetches `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` via `httpx.AsyncClient` and opens `AsyncConnectionPool` (`prepare_threshold=None`, `statement_timeout=5000`).
- **Database writes:** Transactional writes across domain/health tables; imports and `DELETE /v1/health/data` serialize per user via advisory locks.
- **Filesystem:** `scripts/export_openapi.py` writes `packages/api-client/openapi.json` (UTF-8, LF).

## Verification

From `apps/api/`: `uv run ruff check`, `uv run pytest -rs` (`test_rls_integration.py` runs when `127.0.0.1:54322` is reachable; `-rs` reports skips), `uv run python scripts/export_openapi.py --check`.
