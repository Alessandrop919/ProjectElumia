# api (`apps/api`)

## Overview

Python 3.13 / FastAPI backend (`uv`, `pyproject.toml`, `.python-version`), serving `/health`, `/v1/me`, `/v1/exercises`, `/v1/workouts`, `/v1/workout-templates`, `/v1/health`, `/v1/external-activities`, `/v1/activity-history`, `/v1/nutrition`, and `/v1/observatory` with `ES256` JWKS auth, transaction-scoped RLS (`psycopg_pool`), canonical `ErrorResponse` envelopes, and deterministic OpenAPI 3.1 export per [ADR-0001](../../docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md), [ADR-0003](../../docs/architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md), and [ADR-0004](../../docs/architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md). See [AGENTS.md](./AGENTS.md) and [../../AGENTS.md](../../AGENTS.md).

## Interface

- `[pyproject.toml]` — `api` package (`>=3.13`, `uv_build`), deps, `api.main:app` entrypoint, Pytest `asyncio_mode = "auto"`.
- `[.python-version]` — Python `3.13`.
- `[.env.example]` — Env template (`DATABASE_URL`, `TEST_ADMIN_DATABASE_URL`, `SUPABASE_*`, `JWKS_CACHE_TTL_SECONDS`, `CORS_ORIGINS`).
- `[scripts/export_openapi.py]` — `--output` / `--check` OpenAPI export to `packages/api-client/openapi.json` without `.env`.
- Read-only exercise insights ([./src/api/routers/exercise_insights.py](./src/api/routers/exercise_insights.py)): `getExerciseInsights` (`GET /v1/exercises/{exercise_id}/insights`) and `listExerciseHistory` (`GET /v1/exercises/{exercise_id}/history`, `limit` `1..100` default `20`, `offset` `0..9223372036854775807` default `0`).
- Weekly Observatory Briefing ([./src/api/routers/observatory.py](./src/api/routers/observatory.py)): `getWeeklyObservatoryBriefing` (`GET /v1/observatory/weekly-briefing`, optional `week_start`), per the [US-0028 design](../../docs/designs/features/us-0028-weekly-observatory-briefing.md). `GET /v1/me` returns and `PUT /v1/me/profile` writes its `weekly_workout_target` (`1..14`, default `4`) and `daily_step_target` (`1000..50000`, default `8000`).
- `src`: [./src/README.md](./src/README.md) — `uv_build` package container (`src/api/`).
- `tests`: [./tests/README.md](./tests/README.md) — Pytest unit and local Supabase RLS suite.
- Package contract: [./src/api/README.md](./src/api/README.md).

## Invariants

- **Auth & RLS (`ADR-0001`):** `extra="forbid"` Pydantic validation, `ES256`-only JWKS verification before DB checkout, fail-closed transaction-scoped RLS (`elumia_api` -> `SET LOCAL ROLE authenticated`), redacted auth headers in error logs.
- **Ownership & derivations:** Catalog exercises are read-only; PRs (`is_pr`, `pr_count`), template `last_used_at`, and `suggested_weight_kg` are derived at read time; session `template_id` is captured only at creation.
- **Exercise insights (read-only):** `getExerciseInsights` and `listExerciseHistory` run under caller RLS (plus `ws.user_id` filter), return `404 not_found` for nonexistent or another user's custom exercises (`422` on malformed UUIDs), return `200` with `session_count=0` and empty lists when unlogged, derive best sets, PR timeline, and e1RM (`weight_kg > 0`, `1..12` reps; `reps=1` equals `weight_kg`) at read time using `US-0004` tie-breakers without External Activities, and bound `listExerciseHistory` pagination (`limit` `1..100`, `offset` `0..9223372036854775807`).
- **Zero-env OpenAPI export:** Importing `api.main:app` reads only `CorsSettings` (`cors_origins=[]`); `Settings`, `OffSettings` (standalone with safe defaults for every field), `OpenFoodFactsClient`, `JWKSClient`, and `AsyncConnectionPool` init lazily in `lifespan`.
- **Health archive (`ADR-0003`):** Per-user RLS + explicit owner filter (`app.health_records` JSONB `payload`, `app.external_activities` projection); consent required before import (`403` `health_consent_required`); active `generation` enforced (`409` `import_superseded`); `DELETE /v1/health/data` keeps consent; errors never expose cell/file values; External Activities never affect streaks, PRs, or weekly summary.
- **Nutrition & Open Food Facts proxy (`ADR-0004`):** `OffSettings` restricts `off_base_url` to HTTPS `world.openfoodfacts.org`/`.net`; `OpenFoodFactsClient` enforces `follow_redirects=False`, a 512 KiB streamed body cap, per-worker LRU/TTL caches, singleflight deduplication, and sliding-window rate guards (90 product / 9 search per 60s), raising `503` `external_service_unavailable` (`ExternalServiceUnavailableError`) on unsafe upstream outcomes. Search uses zero DB connections; barcode lookup closes its RLS transaction before any outbound Open Food Facts request; diary entries and Saved Meals persist immutable per-100g snapshots inline, with `"today"` resolved in `app.profiles.timezone` (`"UTC"` fallback).
- **Weekly briefing (read-only):** `week_start` must be a Monday from `2000-01-03` to the current week in `app.profiles.timezone` (`422`); scores are computed at read time and never stored; External Activities appear per day but do not score; health read errors log SQLSTATE only and return a generic `500`.
- **No avatar proxying:** DiceBear `9.x` PNG URLs validate and reconstruct locally without `api.dicebear.com` requests.
- **Governance:** `uv` only (`pyproject.toml`, `uv.lock`).

## Side Effects

- **Network:** `lifespan` fetches `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` via `httpx.AsyncClient`, opens `AsyncConnectionPool` (`prepare_threshold=None`, `statement_timeout=5000`), and initializes `OpenFoodFactsClient` (outbound `GET` to `${OFF_BASE_URL}` `/api/v2/product/{barcode}` and `/cgi/search.pl` on nutrition search/barcode misses).
- **Database writes:** Transactional writes across domain/health/nutrition tables; imports, `DELETE /v1/health/data`, and per-user caps (custom foods, daily diary entries, saved meals) serialize per user via advisory locks.
- **Filesystem:** `scripts/export_openapi.py` writes `packages/api-client/openapi.json` (UTF-8, LF).

## Verification

From `apps/api/`: `uv run ruff check`, `uv run pytest -rs` (`test_rls_integration*.py` and DB-backed tests in `test_health_*`, `test_activity_history.py`, `test_nutrition_*`, `test_saved_meals.py`, `test_observatory_router.py` run when `127.0.0.1:54322` is reachable; `-rs` reports skips), `uv run python scripts/export_openapi.py --check`.
