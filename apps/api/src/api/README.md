# api (`apps/api/src/api`)

## Overview

FastAPI ASGI package (`[../../pyproject.toml:tool.fastapi]`, `api.main:app`) serving `/health` and `/v1/*` (`me`, `exercises`, `workouts`, `workout-templates`, `health`, `external-activities`, `activity-history`).

## Interface

- `[__init__.py]` — Package marker (`auth/`, `db/`, `routers/`, `health/`, `schemas/` too).
- `[main.py:app]` (`create_app`, `lifespan`) — CORS, `ErrorResponse` handlers, `/health`, routers, lazy lifespan, `openapi_with_archive_chunk_models`.
- `[config.py:Settings]` (`CorsSettings`) — `pydantic-settings`: startup CORS; runtime DB/JWKS/pool (`jwks_url`).
- `[auth/jwks.py:JWKSClient]` (`AuthenticatedUser`) — `ES256` verifier (`httpx`, `PyJWKSet`, singleflight, TTL/`kid` cooldown, `leeway=30`).
- `[auth/dependencies.py:get_current_user]` — Bearer JWT dependency before DB checkout.
- `[db/session.py:get_authenticated_db]` (`create_db_pool`, `AuthenticatedDb`) — `AsyncConnectionPool` (`statement_timeout=5000`) transaction RLS.
- `[routers/me.py:router]` — `/v1/me*` (`get_me`, `upsert_my_profile` `COALESCE` upsert + `bottts-neutral` seed).
- `[routers/exercises.py:router]` — `/v1/exercises` filter/escaped search, custom CRUD (`403`/`404`/`409`).
- `[routers/exercise_references.py:resolve_exercise_modalities]` — Modality check, `FOR KEY SHARE` locks, per-`loc` `422`.
- `[routers/workouts.py:router]` (`hydrate_session_summaries`) — `/v1/workouts` CRUD, `/duplicate`, `/summary`, PR hydration.
- `[routers/workout_templates.py:router]` — `/v1/workout-templates` CRUD (`last_used_at`, 50-cap, unique name, `suggested_weight_kg`).
- `[routers/health.py:router]` — `/v1/health`: status, `/consent`, `text/csv` `exercise-imports`, `archive-imports` (`start`/`chunks`/`complete`), `DELETE /data`.
- `[routers/activity_history.py:router]` — `/v1/external-activities/{record_id}`, `/v1/activity-history` merged feed.
- `[health/samsung_exercise_csv.py:parse_exercise_csv]` (`project_exercise`, `ExerciseCsvError`) — Pure exercise CSV parser/projector.
- `[health/archive_parser.py:parse_category_csv]` (`plan_file`, `ArchiveParseError`) — Pure archive CSV/JSON merger (`EXCLUDED_CATEGORIES`, `SOURCE_SKIPPED_CATEGORIES`, T1–T3, `row-sha256:`).
- `[schemas/errors.py:ErrorResponse]` (`ErrorDetail`, `ApiError`) — `401`/`403`/`404`/`409`/`503` errors.
- `[schemas/profile.py:ProfileUpsertRequest]` (`MeResponse`, `APPROVED_DICEBEAR_STYLES`) — Profile/DiceBear.
- `[schemas/exercises.py:ExerciseWriteRequest]` — Exercise models.
- `[schemas/workouts.py:WorkoutSessionCreateRequest]` — Workout models.
- `[schemas/workout_templates.py:WorkoutTemplateWriteRequest]` — Template models.
- `[schemas/health.py:ActivityHistoryListResponse]` — Health/history models.

## Invariants

- **Auth before DB:** `get_current_user` precedes `get_authenticated_db`; `401`/`503` never check out DB.
- **Strict `ES256` & claims:** Rejects `HS256`, `none`, missing `kid`, bad sigs, wrong `iss`/`aud`/`role`, non-UUID `sub` (`401`); checks optional `nbf`; JWKS errors -> `503`.
- **Transaction RLS:** Queries run in `conn.transaction()` with `set_config(..., true)` + `SET LOCAL ROLE authenticated`, blocking pooled claim leakage.
- **DiceBear `9.x` URLs:** `validate_and_normalize_dicebear_url` requires `<=200` chars, no `#`/whitespace/controls, `https://api.dicebear.com` (no userinfo/port), `/9.x/<style>/png` (6 styles), `seed` `^[A-Za-z0-9_-]{1,64}$`, `size=128`; rebuilds URL locally (zero outbound fetches).
- **Read-time PR & templates:** 1 PR/exercise (strength: max non-zero `weight_kg` then `reps`; cardio: max non-zero `distance_km` then min duration, else max duration; earliest wins ties). `last_used_at` and advisory `suggested_weight_kg` (latest session by block then set) are never stored.
- **Templates & sessions:** 50 templates/user (`409` advisory lock), case-insensitive unique names (`409`); `resolve_exercise_modalities` locks custom rows `FOR KEY SHARE`; session `template_id` set at creation only (`NULL` if missing; kept on duplicate while existing).
- **Consent, bounds & value-free errors:** Consent (`403` `health_consent_required`) precedes writes/parses; 5 MiB streamed body cap & chunk checks precede DB checkout; DB errors log SQLSTATE only -> generic `500`; error `details` hold reason/line/columns only, never cell/file values.
- **Idempotent, non-downgrading upserts:** Key `(user, source, channel, data_type, source_record_id)`; equal `row` -> `unchanged`; older `update_time` never overwrites newer; extra keys (`files`) survive. `files` cap `MAX_FILES_BYTES` (16 MiB/record), skip changed older-`export_id` files (`older_export`), enforce `_MAX_FILES_LOADED_BYTES` (128 MiB) / `_MAX_FILES_WORK_BYTES` (512 MiB) via `asyncio.to_thread`; chunks/complete require active `generation` (`409` `import_superseded`).
- **Delete vs import lock:** Shared per-user `pg_advisory_xact_lock`; `DELETE /v1/health/data` clears `app.health_records` (cascading projections), `app.health_data_imports`, `app.health_archive_imports`, keeping consent.
- **History & log redaction:** `list_activity_history` snapshot-pages both kinds (External Activities for `session_type=all` only; ignored by summary/streaks/PRs). Unhandled exceptions scrub `authorization`, `cookie`, `proxy-authorization` headers, omitting traces/secrets.

## Side Effects

- Outbound `GET` `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` on cold cache, TTL expiry, or cooled-down unknown `kid`.
- Parameterized SQL via `AsyncConnectionPool` across `app.*`; health imports/deletes take `pg_advisory_xact_lock` and plan files in `asyncio.to_thread`.
- `api.main` logs unhandled exceptions with redacted auth headers.

## Verification

From `apps/api/`: `uv run ruff check`, `uv run pytest -rs`.
