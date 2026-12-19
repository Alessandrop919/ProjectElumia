# tests (`apps/api/tests`)

## Overview

Automated `pytest` suite for `apps/api/` (`[../pyproject.toml:tool.pytest.ini_options]`, `asyncio_mode = "auto"`), covering health checks, `ES256` JWKS verification, `/v1/me`, `/v1/me/profile`, `/v1/exercises`, `/v1/workouts`, and `/v1/workout-templates`, and the `US-0014` / `US-0019` health consent, Samsung Health exercise and chunked full-archive import, and activity history contracts, deterministic OpenAPI export, and live PostgreSQL RLS integration.

## Interface

- `[conftest.py]` — Ephemeral `ES256KeyPair` / JWT builders, `FakeClock`, `httpx.MockTransport` JWKS factory, local Postgres reachability probe (`is_local_supabase_postgres_reachable`), and ephemeral `auth.users` seed/cleanup helpers.
- `[test_health.py]` — Verifies `GET /health` returns HTTP `200` `{"status": "ok"}`.
- `[test_auth_jwks.py]` — Unit tests for `CorsSettings`, `Settings.jwks_url`, `create_db_pool`, `JWKSClient` caching/rotation/cooldown/singleflight, `401` token rejections, upstream `503` mapping, and `get_current_user` -> `get_authenticated_db` dependency order.
- `[test_me_endpoints.py]` — In-memory `_FakePool` tests for `GET /v1/me`, `PUT /v1/me/profile` onboarding defaults and partial updates, DiceBear `9.x` URL validation/canonicalization, Space Theme & `extra="forbid"` `422` validation, `401`/`503` zero-DB-checkout guarantees, sanitized `500` error logging, CORS preflight, and zero-env OpenAPI export drift (`--check`).
- `[test_exercises.py]` — Typed error envelopes, `/v1/exercises` filtering, search escaping, CRUD, and `403`/`404`/`409` rules.
- `[test_workouts.py]` — `/v1/workouts` validation, CRUD, duplication, derived PR, and weekly summary.
- `[test_workout_templates.py]` — `/v1/workout-templates` target normalization and payload validation, inaccessible-exercise `422` details, the per-user limit and duplicate-name `409` mapping, suggested-weight matching, authentication before DB checkout, and OpenAPI operations.
- `[test_samsung_exercise_csv.py]` — Pure parser and projection tests: metadata and header validation, row/column/length caps, skip reasons and precedence, duplicate ids, type-code mapping, unit conversions, out-of-range and malformed values, Unicode digits, adversarial-input bounds, and error messages free of cell values.
- `[test_archive_parser.py]` — Pure parser and file-merge tests for `api.health.archive_parser`: excluded categories, `read_category` BOM/quotes, time rules T1–T3, `row-sha256:` fallback identifiers, `other_source` category rules, `export_id` validation and ordering, `<datauuid>.<field>.json` target parsing, `plan_file` `no_record`/`invalid_json`/`older_export`/`record_too_large` (16 MiB cap) decisions, 20,000-row cap, and content-free errors.
- `[test_health_consent.py]` — Authentication before DB checkout, OpenAPI operations and documented errors, idempotent consent, integration status per stage, and `DELETE /v1/health/data` keeping consent, workouts, and other users' data.
- `[test_health_import.py]` — Import authentication, `403` without consent, no DB connection held while the body is read, the 5 MiB body cap, file-level `422` rejections without cell values, per-row and aggregate payload caps, OpenAPI `text/csv` body, archive and projection writes with re-import counts, no downgrade by an older `update_time`, generic database-error handling, a 20,000-row import within 10 seconds, and delete-all against a concurrent import.
- `[test_health_archive_import.py]` — Full-archive import endpoints (`start`, `/{generation}/chunks`, `/{generation}/complete`): authentication and 5 MiB/`invalid_body`/`duplicate_files` checks before DB checkout, `403` without consent, `409` `import_superseded` after a newer generation or `DELETE /v1/health/data`, CSV and per-record JSON `files` merge/idempotency/older-export protection, attachment to `US-0014` rows, loaded/work file budgets, generic `500` DB errors without row content, and OpenAPI `oneOf` requestBody components.
- `[test_activity_history.py]` — Authentication and `422` parameter validation before any query, OpenAPI union and parameters, merged ordering, paging and `session_type` filtering, External Activity detail without payload (`404` for missing), and summary/streak/records ignoring External Activities.
- `[test_rls_integration.py]` — Local Supabase PostgreSQL integration tests (skipped via `pytest.mark.skipif` when `127.0.0.1:54322` is unreachable) verifying fail-closed `elumia_api` privileges, cross-user `FORCE ROW LEVEL SECURITY` isolation, `updated_at` trigger and backfill parity, `ON DELETE CASCADE`, pooled connection claim reset, `app.profiles` `CHECK` constraints, Workouts isolation, ownership, constraints, locking, cascade, and timezone-aware streak, and Workout Templates isolation, constraints, API CRUD and suggested weights, template deletion clearing the session origin, account deletion, and concurrency races (template limit, exercise deletion, session create/duplicate), plus the health data archive (`test_health_data_archive_rls_isolation_and_consent`, `test_health_data_archive_postgres_constraints`, `test_health_data_archive_cascades_on_account_deletion`, `test_health_archive_imports_rls_pk_and_cascade`).

## Invariants

- Unit test modules (`test_health.py`, `test_auth_jwks.py`, `test_me_endpoints.py`, `test_exercises.py`, `test_workouts.py`, `test_workout_templates.py`, `test_samsung_exercise_csv.py`, `test_archive_parser.py`) run fully in-memory with zero external network or DB dependencies.
- `test_health_consent.py`, `test_health_import.py`, `test_health_archive_import.py`, and `test_activity_history.py` mix in-memory tests (authentication, validation, OpenAPI) with database-backed tests marked `_requires_local_supabase`, which are skipped (reported via `-rs`) when `127.0.0.1:54322` is unreachable.
- `test_rls_integration.py` seeds ephemeral `auth.users` rows via `TEST_ADMIN_DATABASE_URL` and always deletes them in `finally:` blocks; when local Supabase is stopped, skips are reported explicitly via `-rs`.

## Side Effects

- The database-backed tests in `test_health_consent.py`, `test_health_import.py`, `test_health_archive_import.py`, and `test_activity_history.py` seed ephemeral users and write and delete health archive rows in local Supabase.
- `test_me_endpoints.py` runs `scripts/export_openapi.py` in a subprocess targeting pytest's `tmp_path`.
- `test_rls_integration.py` inserts and cleans up ephemeral rows in local `auth.users`, `app.profiles`, and the Workouts, Workout Templates, and health data archive tables when local Supabase is running.

## Verification

From `apps/api/`:
- `uv run ruff check`
- `uv run pytest -rs`
