# tests (`apps/api/tests`)

## Overview

Automated `pytest` suite for `apps/api/` (`[../pyproject.toml:tool.pytest.ini_options]`, `asyncio_mode = "auto"`), covering health checks, `ES256` JWKS verification, `/v1/me`, `/v1/me/profile`, `/v1/exercises`, `/v1/workouts`, and `/v1/workout-templates` contracts, deterministic OpenAPI export, and live PostgreSQL RLS integration.

## Interface

- `[conftest.py]` — Ephemeral `ES256KeyPair` / JWT builders, `FakeClock`, `httpx.MockTransport` JWKS factory, local Postgres reachability probe (`is_local_supabase_postgres_reachable`), and ephemeral `auth.users` seed/cleanup helpers.
- `[test_health.py]` — Verifies `GET /health` returns HTTP `200` `{"status": "ok"}`.
- `[test_auth_jwks.py]` — Unit tests for `CorsSettings`, `Settings.jwks_url`, `create_db_pool`, `JWKSClient` caching/rotation/cooldown/singleflight, `401` token rejections, upstream `503` mapping, and `get_current_user` -> `get_authenticated_db` dependency order.
- `[test_me_endpoints.py]` — In-memory `_FakePool` tests for `GET /v1/me`, `PUT /v1/me/profile` onboarding defaults and partial updates, DiceBear `9.x` URL validation/canonicalization, Space Theme & `extra="forbid"` `422` validation, `401`/`503` zero-DB-checkout guarantees, sanitized `500` error logging, CORS preflight, and zero-env OpenAPI export drift (`--check`).
- `[test_exercises.py]` — Typed error envelopes, `/v1/exercises` filtering, search escaping, CRUD, and `403`/`404`/`409` rules.
- `[test_workouts.py]` — `/v1/workouts` validation, CRUD, duplication, derived PR, and weekly summary.
- `[test_workout_templates.py]` — `/v1/workout-templates` target normalization and payload validation, inaccessible-exercise `422` details, the per-user limit and duplicate-name `409` mapping, suggested-weight matching, authentication before DB checkout, and OpenAPI operations.
- `[test_rls_integration.py]` — Local Supabase PostgreSQL integration tests (skipped via `pytest.mark.skipif` when `127.0.0.1:54322` is unreachable) verifying fail-closed `elumia_api` privileges, cross-user `FORCE ROW LEVEL SECURITY` isolation, `updated_at` trigger and backfill parity, `ON DELETE CASCADE`, pooled connection claim reset, `app.profiles` `CHECK` constraints, Workouts isolation, ownership, constraints, locking, cascade, and timezone-aware streak, and Workout Templates isolation, constraints, API CRUD and suggested weights, template deletion clearing the session origin, account deletion, and concurrency races (template limit, exercise deletion, session create/duplicate).

## Invariants

- Unit test modules (`test_health.py`, `test_auth_jwks.py`, `test_me_endpoints.py`, `test_exercises.py`, `test_workouts.py`, `test_workout_templates.py`) run fully in-memory with zero external network or DB dependencies.
- `test_rls_integration.py` seeds ephemeral `auth.users` rows via `TEST_ADMIN_DATABASE_URL` and always deletes them in `finally:` blocks; when local Supabase is stopped, skips are reported explicitly via `-rs`.

## Side Effects

- `test_me_endpoints.py` runs `scripts/export_openapi.py` in a subprocess targeting pytest's `tmp_path`.
- `test_rls_integration.py` inserts and cleans up ephemeral rows in local `auth.users`, `app.profiles`, and the Workouts and Workout Templates tables when local Supabase is running.

## Verification

From `apps/api/`:
- `uv run ruff check`
- `uv run pytest -rs`
