# tests (`apps/api/tests`)

## Overview

`pytest` suite for `apps/api/` (`[../pyproject.toml:tool.pytest.ini_options]`, `asyncio_mode = "auto"`), covering in-memory unit/endpoint contracts, OpenAPI drift, and local Supabase RLS integration.

## Interface

- `[conftest.py]` — `ES256KeyPair`, `make_es256_token`, `FakeClock`, `jwks_transport_factory`, `is_local_supabase_postgres_reachable`, `seed_auth_user`/`delete_auth_user`.
- `[test_health.py]` — In-memory `GET /health` `200` check.
- `[test_auth_jwks.py]` — `CorsSettings`, `Settings.jwks_url`, `create_db_pool`, `JWKSClient` caching/rotation/singleflight, `401`/`503`, auth-before-DB.
- `[test_me_endpoints.py]` — `_FakePool` tests for `/v1/me*`, DiceBear `9.x`, briefing target defaults and bounds, `401`/`503` zero-DB, redacted `500` logs, CORS, `export_openapi.py --check`.
- `[test_exercises.py]` — `/v1/exercises` filtering, escaped search, CRUD, `403`/`404`/`409`.
- `[test_workouts.py]` — `/v1/workouts` validation, CRUD, duplication, derived PR, weekly summary.
- `[test_workout_templates.py]` — `/v1/workout-templates` targets, `422` refs, `409` limit/name, `suggested_weight_kg`, auth-before-DB, OpenAPI.
- `[test_samsung_exercise_csv.py]` — Pure `samsung_exercise_csv` parser/projector (caps, skips, duplicate IDs, type codes, units, bounds, value-free errors).
- `[test_archive_parser.py]` — Pure `archive_parser` (excluded/`other_source`, T1–T3 time, `row-sha256:`, `export_id`, `plan_file` 16 MiB cap, value-free errors).
- `[test_health_consent.py]` — In-memory auth/OpenAPI + `_requires_local_supabase` consent, status, `DELETE /v1/health/data`.
- `[test_health_import.py]` — In-memory auth/cap/CSV-`422` + `_requires_local_supabase` `exercise-imports`, non-downgrade, `500`, 20k-row perf, concurrent delete-all.
- `[test_health_archive_import.py]` — In-memory auth/5 MiB/budget/OpenAPI `oneOf` + `_requires_local_supabase` `start`/`chunks`/`complete`, `409` `import_superseded`, merges, `500`.
- `[test_activity_history.py]` — In-memory auth/`422`/OpenAPI + `_requires_local_supabase` merged paging, `session_type`, External Activity detail, summary/PR isolation.
- `[test_nutrition_schemas.py]` — Pure `schemas/nutrition.py` validators, bounds, strict types, and `Decimal` macro math (`compute_entry_totals`, `sum_nutrition_totals`).
- `[test_open_food_facts.py]` — Pure `OffSettings` origin validation, barcode helpers, `normalize_off_product` (kJ->kcal, stubs, bounds), and `OpenFoodFactsClient` (`MockTransport`: LRU/TTL caches, alias retry, 512 KiB cap, 90/9 rate guards, singleflight, `503`).
- `[test_nutrition_foods.py]` — In-memory `/v1/nutrition/custom-foods*`, `/foods/search`, `/foods/barcode/{barcode}` (auth-before-DB, DB-before-OFF, `409`, `503`, OpenAPI) + `_requires_local_db` FORCE RLS/canonical barcode CRUD.
- `[test_nutrition_diary.py]` — In-memory `/v1/nutrition/targets`, `/summary`, `/diary`, `/diary/entries*` (timezone `today`, 4-slot order, unrounded sum, 100/day `409`, auth-before-DB, OpenAPI) + `_requires_local_db` FORCE RLS.
- `[test_saved_meals.py]` — In-memory `/v1/nutrition/saved-meals*`, `/from-slot`, `/{meal_id}/apply` (3 item modes, provenance degradation, 100-meal/30-item/100-day caps, auth-before-DB, OpenAPI) + `_requires_local_db` FORCE RLS.
- `[test_observatory_scoring.py]` — Pure `observatory_scoring` boundaries: daily curves, weekly pillars, effective weights, sleep merge, step counts, HRV baseline, score change.
- `[test_observatory_router.py]` — In-memory auth-before-DB/OpenAPI + `_requires_local_supabase` `/v1/observatory/weekly-briefing` (`week_start` limits, profile timezone, targets, nutrition, sleep/steps time rules, External Activity badges, value-free health `500`).
- `[rls_helpers.py]` — Helpers shared by the DB-backed modules: `templates_api` fixture (`_TemplatesApi`), `_set_rls_context`, `_wait_for_blocked_pids`, exercise/session helpers, health and nutrition insert SQL and payloads.
- `test_rls_integration*.py` — Local Supabase integration (`skipif` `127.0.0.1:54322` unreachable):
  - `[test_rls_integration.py]` — `elumia_api` fail-closed role, profile and briefing target RLS and `CHECK` bounds, triggers/cascades, pool claim reset, avatar/theme constraints, avatar backfill.
  - `[test_rls_integration_workouts.py]` — Exercises and workouts RLS, constraints, `FOR KEY SHARE`/`FOR UPDATE` races, weekly summary.
  - `[test_rls_integration_templates.py]` — Workout Templates RLS, constraints, API, suggested weights, limit and deletion races, session origin.
  - `[test_rls_integration_health.py]` — Health data archive and archive import RLS, consent gating, constraints, cascades.
  - `[test_rls_integration_nutrition.py]` — Nutrition RLS/composite FKs/canonical barcodes/`ON DELETE SET NULL`/cap races, isolation from Samsung Health deletion.
  - `[test_rls_integration_insights.py]` — Exercise insights isolation and weekly-briefing user isolation.

## Invariants

- Unit modules (`test_health.py`, `test_auth_jwks.py`, `test_me_endpoints.py`, `test_exercises.py`, `test_workouts.py`, `test_workout_templates.py`, `test_samsung_exercise_csv.py`, `test_archive_parser.py`, `test_nutrition_schemas.py`, `test_open_food_facts.py`, `test_observatory_scoring.py`) run in-memory with zero network or DB dependencies.
- `test_health_consent.py`, `test_health_import.py`, `test_health_archive_import.py`, `test_activity_history.py`, `test_nutrition_foods.py`, `test_nutrition_diary.py`, `test_saved_meals.py`, and `test_observatory_router.py` mix in-memory checks with local-Supabase DB tests skipped (reported via `-rs`) when `127.0.0.1:54322` is unreachable.
- `test_rls_integration*.py` seed ephemeral `auth.users` rows via `TEST_ADMIN_DATABASE_URL` and delete them in `finally:` blocks; skips are reported explicitly via `-rs`.

## Side Effects

- DB-backed tests in `test_health_consent.py`, `test_health_import.py`, `test_health_archive_import.py`, `test_activity_history.py`, `test_nutrition_foods.py`, `test_nutrition_diary.py`, `test_saved_meals.py`, `test_observatory_router.py`, and `test_rls_integration*.py` seed and clean up ephemeral local Supabase users and domain/health/nutrition rows.
- `test_me_endpoints.py` runs `scripts/export_openapi.py` in a subprocess targeting `tmp_path`.

## Verification

From `apps/api/`: `uv run ruff check`, `uv run pytest -rs`.
