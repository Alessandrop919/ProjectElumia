# tests (`apps/api/tests`)

## Overview

`pytest` suite for `apps/api/` (`[../pyproject.toml:tool.pytest.ini_options]`, `asyncio_mode = "auto"`), covering in-memory unit/endpoint contracts, OpenAPI drift, and local Supabase RLS integration.

## Interface

- `[conftest.py]` — `ES256KeyPair`, `make_es256_token`, `FakeClock`, `jwks_transport_factory`, `is_local_supabase_postgres_reachable`, `seed_auth_user`/`delete_auth_user`.
- `[test_health.py]` — In-memory `GET /health` `200` check.
- `[test_auth_jwks.py]` — `CorsSettings`, `Settings.jwks_url`, `create_db_pool`, `JWKSClient` caching/rotation/singleflight, `401`/`503`, auth-before-DB.
- `[test_me_endpoints.py]` — `_FakePool` tests for `/v1/me*`, DiceBear `9.x`, `401`/`503` zero-DB, redacted `500` logs, CORS, `export_openapi.py --check`.
- `[test_exercises.py]` — `/v1/exercises` filtering, escaped search, CRUD, `403`/`404`/`409`.
- `[test_workouts.py]` — `/v1/workouts` validation, CRUD, duplication, derived PR, weekly summary.
- `[test_workout_templates.py]` — `/v1/workout-templates` targets, `422` refs, `409` limit/name, `suggested_weight_kg`, auth-before-DB, OpenAPI.
- `[test_samsung_exercise_csv.py]` — Pure `samsung_exercise_csv` parser/projector (caps, skips, duplicate IDs, type codes, units, bounds, value-free errors).
- `[test_archive_parser.py]` — Pure `archive_parser` (excluded/`other_source`, T1–T3 time, `row-sha256:`, `export_id`, `plan_file` 16 MiB cap, value-free errors).
- `[test_health_consent.py]` — In-memory auth/OpenAPI + `_requires_local_supabase` consent, status, `DELETE /v1/health/data`.
- `[test_health_import.py]` — In-memory auth/cap/CSV-`422` + `_requires_local_supabase` `exercise-imports`, non-downgrade, `500`, 20k-row perf, concurrent delete-all.
- `[test_health_archive_import.py]` — In-memory auth/5 MiB/budget/OpenAPI `oneOf` + `_requires_local_supabase` `start`/`chunks`/`complete`, `409` `import_superseded`, merges, `500`.
- `[test_activity_history.py]` — In-memory auth/`422`/OpenAPI + `_requires_local_supabase` merged paging, `session_type`, External Activity detail, summary/PR isolation.
- `[test_rls_integration.py]` — Local Supabase integration (`skipif` `127.0.0.1:54322` unreachable): `elumia_api` RLS, `FORCE ROW LEVEL SECURITY`, triggers/cascades, pool claim reset, constraints, concurrency races, health archive RLS.

## Invariants

- Unit modules (`test_health.py`, `test_auth_jwks.py`, `test_me_endpoints.py`, `test_exercises.py`, `test_workouts.py`, `test_workout_templates.py`, `test_samsung_exercise_csv.py`, `test_archive_parser.py`) run in-memory with zero network or DB dependencies.
- `test_health_consent.py`, `test_health_import.py`, `test_health_archive_import.py`, and `test_activity_history.py` mix in-memory checks with `_requires_local_supabase` DB tests skipped (reported via `-rs`) when `127.0.0.1:54322` is unreachable.
- `test_rls_integration.py` seeds ephemeral `auth.users` rows via `TEST_ADMIN_DATABASE_URL` and deletes them in `finally:` blocks; skips are reported explicitly via `-rs`.

## Side Effects

- DB-backed tests in `test_health_consent.py`, `test_health_import.py`, `test_health_archive_import.py`, `test_activity_history.py`, and `test_rls_integration.py` seed and clean up ephemeral local Supabase users and domain/health rows.
- `test_me_endpoints.py` runs `scripts/export_openapi.py` in a subprocess targeting `tmp_path`.

## Verification

From `apps/api/`: `uv run ruff check`, `uv run pytest -rs`.
