# api (`apps/api/src/api`)

## Overview

FastAPI ASGI package (`[../../pyproject.toml:tool.fastapi]`, `api.main:app`) serving `/health` and `/v1/*` (`me`, `exercises`, `workouts`, `workout-templates`, `health`, `external-activities`, `activity-history`, `nutrition`, `observatory`).

## Interface

- `[__init__.py]` — Package marker (`auth/`, `db/`, `routers/`, `health/`, `services/`, `schemas/` too).
- `[main.py:app]` (`create_app`, `lifespan`) — CORS, `ErrorResponse` handlers, `/health`, routers (including `nutrition_foods_router`, `nutrition_library_router`, `nutrition_diary_router`, `saved_meals_router`, `observatory_router`), lazy lifespan (`app.state.off_client` too), `openapi_with_archive_chunk_models`.
- `[config.py:Settings]` (`CorsSettings`, `OffSettings`, `validate_off_origin`) — `pydantic-settings`: startup CORS; standalone OFF settings with safe defaults; runtime DB/JWKS/pool (`jwks_url`).
- `[auth/jwks.py:JWKSClient]` (`AuthenticatedUser`) — `ES256` verifier (`httpx`, `PyJWKSet`, singleflight, TTL/`kid` cooldown, `leeway=30`).
- `[auth/dependencies.py:get_current_user]` — Bearer JWT dependency before DB checkout.
- `[db/session.py:get_authenticated_db]` (`create_db_pool`, `AuthenticatedDb`) — `AsyncConnectionPool` (`statement_timeout=5000`) transaction RLS.
- `[routers/me.py:router]` — `/v1/me*` (`get_me`, `upsert_my_profile` `COALESCE` upsert, including the briefing targets, + `bottts-neutral` seed).
- `[routers/body.py:router]` — `GET /v1/me/body` (`getMyBodyData`) returns the caller's optional private body data (all `null` when no row exists); `PUT /v1/me/body` (`upsertMyBodyData`) performs full replacement (all-null deletes any existing row; validates `birth_year` against caller's `profiles.timezone` year); `DELETE /v1/me/body` (`deleteMyBodyData`) removes the caller's row (idempotent `204`); none alter `app.nutrition_targets`.
- `[routers/exercises.py:router]` — `/v1/exercises` filter/escaped search, custom CRUD (`403`/`404`/`409`).
- `[routers/exercise_references.py:resolve_exercise_modalities]` — Modality check, `FOR KEY SHARE` locks, per-`loc` `422`.
- `[routers/workouts.py:router]` (`hydrate_session_summaries`) — `/v1/workouts` CRUD, `/duplicate`, `/summary`, PR hydration.
- `[routers/workout_templates.py:router]` — `/v1/workout-templates` CRUD (`last_used_at`, 50-cap, unique name, `suggested_weight_kg`).
- `[routers/health.py:router]` — `/v1/health`: status, `/consent` (requires `{"version": 2}`), `text/csv` `exercise-imports`, `archive-imports` (`start`/`chunks`/`complete`), `DELETE /data`.
- `[routers/activity_history.py:router]` — `/v1/external-activities/{record_id}`, `/v1/activity-history` merged feed.
- `[routers/nutrition_foods.py:router]` (`get_off_client`) — `/v1/nutrition/custom-foods*` CRUD (500-cap, escaped search, canonical barcode + name/brand `409`), `/v1/nutrition/foods/search`, `/v1/nutrition/foods/barcode/{barcode}`.
- `[routers/nutrition_library.py:router]` — `GET /v1/nutrition/library` (`listLibraryFoods`): personal and Custom Foods in one list (escaped search, `limit` `1..100`, `offset` up to `MAX_LIBRARY_OFFSET`); `DELETE /v1/nutrition/library/{off_code}` (`removeLibraryFood`): `204`, or `404` when the caller does not list the code.
- `[routers/nutrition_diary.py:router]` — `/v1/nutrition/targets`, `/v1/nutrition/targets/suggestion` (`getNutritionTargetsSuggestion`, read-only), `/v1/nutrition/summary`, `/v1/nutrition/diary`, `/v1/nutrition/diary/entries*` (`profiles.timezone` today, 100/day cap, inline snapshots).
- `[routers/saved_meals.py:router]` — `/v1/nutrition/saved-meals*`, `/from-slot`, `/{meal_id}/apply` (100-cap, 30-item cap, `FOR KEY SHARE` provenance degradation, independent diary copies).
- `[routers/observatory.py:router]` — `GET /v1/observatory/weekly-briefing` (`getWeeklyObservatoryBriefing`): one RLS transaction reads the requested and previous ISO weeks (reuses `hydrate_session_summaries` and the nutrition diary helpers).
- `[services/energy.py:suggest_daily_targets]` (`SuggestedTargets`, `TargetSuggestionResult`) — Pure `Decimal` (`ROUND_HALF_UP`) Mifflin-St Jeor daily calorie and macro target suggestion math with under-18 gate, missing-field list, and clinical floors; no I/O.
- `[services/observatory_scoring.py:score_week]` (`WeekInput`, `WeekScores`, `combine_scores`, `merge_sleep_minutes`, `daily_steps`, `score_change`) — Pure daily and weekly Alignment Score math, no I/O.
- `[services/timezones.py:resolve_valid_timezone]` — Valid IANA `profiles.timezone`, else `UTC`.
- `[services/open_food_facts.py:OpenFoodFactsClient]` (`NormalizedOffFood`, `BarcodeLookupCacheEntry`, `validate_barcode`, `canonical_barcode_key`, `normalize_off_product`) — Bounded async OFF proxy client (512 KiB cap, LRU/TTL caches, singleflight, 90/9 rate guards, kJ->kcal, stub prefill).
- `[health/samsung_exercise_csv.py:parse_exercise_csv]` (`project_exercise`, `ExerciseCsvError`) — Pure exercise CSV parser/projector.
- `[health/archive_parser.py:parse_category_csv]` (`plan_file`, `ArchiveParseError`) — Pure archive CSV/JSON merger (`EXCLUDED_CATEGORIES`, `SOURCE_SKIPPED_CATEGORIES`, T1–T3, `row-sha256:`).
- `[schemas/errors.py:ErrorResponse]` (`ErrorDetail`, `ApiError`, `ExternalServiceUnavailableError`) — `401`/`403`/`404`/`409`/`503` errors.
- `[schemas/profile.py:ProfileUpsertRequest]` (`ProfileResponse`, `MeResponse`, `APPROVED_DICEBEAR_STYLES`) — Profile/DiceBear; optional strict-integer `weekly_workout_target` (`1..14`) and `daily_step_target` (`1000..50000`) writes, `null` rejected.
- `[schemas/body.py:BodyDataWriteRequest]` (`BodyDataResponse`, `EMPTY_BODY_DATA_RESPONSE`) — Optional strict private body-data DTOs (`weight_kg` `20.00..350.00` `<=2` dec, `height_cm` `100.0..250.0` `<=1` dec, `birth_year` `1900..2100`, `sex`, `activity_level`, `goal`, `extra="forbid"`).
- `[schemas/exercises.py:ExerciseWriteRequest]` — Exercise models.
- `[schemas/workouts.py:WorkoutSessionCreateRequest]` — Workout models.
- `[schemas/workout_templates.py:WorkoutTemplateWriteRequest]` — Template models.
- `[schemas/health.py:ActivityHistoryListResponse]` — Health/history models.
- `[schemas/nutrition.py:NutritionDiaryDayResponse]` (`CustomFoodWriteRequest`, `CreateNutritionDiaryEntryRequest`, `SavedMealWriteRequest`, `LibraryFoodListResponse`, `NutritionTargetsSuggestionResponse`, `SuggestedNutritionTargets`, `compute_entry_totals`, `sum_nutrition_totals`) — Nutrition DTOs, CHECK-aligned validators, exact `Decimal` math.
- `[schemas/observatory.py:WeeklyObservatoryBriefingResponse]` — Weekly score, Training/Nutrition/Recovery pillars, and seven days (Monday to Sunday).

## Invariants

- **Auth before DB:** `get_current_user` precedes `get_authenticated_db`; `401`/`503` never check out DB.
- **Strict `ES256` & claims:** Rejects `HS256`, `none`, missing `kid`, bad sigs, wrong `iss`/`aud`/`role`, non-UUID `sub` (`401`); checks optional `nbf`; JWKS errors -> `503`.
- **Transaction RLS:** Queries run in `conn.transaction()` with `set_config(..., true)` + `SET LOCAL ROLE authenticated`, blocking pooled claim leakage.
- **DiceBear `9.x` URLs:** `validate_and_normalize_dicebear_url` requires `<=200` chars, no `#`/whitespace/controls, `https://api.dicebear.com` (no userinfo/port), `/9.x/<style>/png` (6 styles), `seed` `^[A-Za-z0-9_-]{1,64}$`, `size=128`; rebuilds URL locally (zero outbound fetches).
- **Read-time PR & templates:** 1 PR/exercise (strength: max non-zero `weight_kg` then `reps`; cardio: max non-zero `distance_km` then min duration, else max duration; earliest wins ties). `last_used_at` and advisory `suggested_weight_kg` (latest session by block then set) are never stored.
- **Templates & sessions:** 50 templates/user (`409` advisory lock), case-insensitive unique names (`409`); `resolve_exercise_modalities` locks custom rows `FOR KEY SHARE`; session `template_id` set at creation only (`NULL` if missing; kept on duplicate while existing).
- **Consent, bounds & value-free errors:** Consent to `HEALTH_CONSENT_VERSION` (`2`; any other stored version counts as no consent) precedes writes/parses, else `403` `health_consent_required`; 5 MiB streamed body cap & chunk checks precede DB checkout; DB errors log SQLSTATE only -> generic `500`; error `details` hold reason/line/columns only, never cell/file values.
- **Idempotent, non-downgrading upserts:** Key `(user, source, channel, data_type, source_record_id)`; equal `row` -> `unchanged`; older `update_time` never overwrites newer; extra keys (`files`) survive. `files` cap `MAX_FILES_BYTES` (16 MiB/record), skip changed older-`export_id` files (`older_export`), enforce `_MAX_FILES_LOADED_BYTES` (128 MiB) / `_MAX_FILES_WORK_BYTES` (512 MiB) via `asyncio.to_thread`; chunks/complete require active `generation` (`409` `import_superseded`).
- **Delete vs import lock:** Shared per-user `pg_advisory_xact_lock`; `DELETE /v1/health/data` clears `app.health_records` (cascading projections), `app.health_data_imports`, `app.health_archive_imports`, keeping consent.
- **History & log redaction:** `list_activity_history` snapshot-pages both kinds (External Activities for `session_type=all` only; ignored by summary/streaks/PRs). Unhandled exceptions scrub `authorization`, `cookie`, `proxy-authorization` headers, omitting traces/secrets.
- **Open Food Facts proxy (`ADR-0004`):** `OffSettings` restricts `off_base_url` to HTTPS `world.openfoodfacts.org`/`.net`; `OpenFoodFactsClient` disables redirects, caps responses at 512 KiB, caches barcodes (`1024` LRU, 24h positive / 15m negative) and searches (`512` LRU, 15m) with singleflight and 90/min product & 9/min search guards, raising `ExternalServiceUnavailableError` (`503` `external_service_unavailable`) on unsafe failures. `/foods/search` returns shared-library name/brand matches before OFF results (one per code, 12/13-digit forms equal, at most `limit`, nothing stored), and on OFF failure returns the matches, or `503` when there are none; it and `/foods/barcode/{barcode}` close their RLS transaction before calling OFF.
- **Nutrition snapshots, caps & math:** Diary entries and Saved Meals store immutable per-100g snapshots inline (`compute_entry_totals` unrounded `Decimal`, `sum_nutrition_totals` rounded once via `ROUND_HALF_UP` to 1 dec); `"today"` resolves in `app.profiles.timezone` (`"UTC"` fallback). Advisory locks guard per-user caps (500 custom foods, 100 diary entries/day, 100 saved meals, 30 items/meal); deleted `custom_food_id` provenance degrades to `NULL` without failing writes or mutating snapshots.
- **Food library list (`ADR-0005`):** `app.personal_foods` take values from `app.food_library`, else from the caller's latest diary (`updated_at`) or Saved Meal (`created_at`) snapshot, else are left out of items and `total`; Custom Foods use `updated_at`. Order: newest use, then source, `off_code`, `custom_food_id`. Removal (`off_code` trimmed, 1..64, no control characters) deletes only the caller's `app.personal_foods` row; library, diary and Saved Meals stay, and logging the food again restores it.

- **Weekly briefing:** Read-only; `week_start` is a Monday from `2000-01-03` to the current week (`422`), sessions dated after today are ignored, and a missing profile row means `UTC` with default targets. `app.health_records` reads filter on owner, `samsung_health`/`export`, and data type; malformed fields give no value, and database errors there log SQLSTATE only -> generic `500`. External Activities are day badges and never score (formulas: [US-0028 design](../../../../docs/designs/features/us-0028-weekly-observatory-briefing.md)).
- **Private body data (`US-0042`):** `/v1/me/body` strips `input`/`ctx`/`url` from `422` validation details (returning only `loc`, `type`, `msg`) and logs only PostgreSQL `SQLSTATE` on DB failures -> generic `500`, keeping raw health values out of logs and error responses. `GET /v1/me/body` returns `EMPTY_BODY_DATA_RESPONSE` (`200`, all `null`) when the caller has no row; `PUT /v1/me/body` replaces all six nullable columns, deletes the row when all six are `null`, and checks `birth_year <= current_year` in `profiles.timezone` (`UTC` fallback); `DELETE /v1/me/body` idempotently removes the caller's row (`204 No Content`). Neither write nor delete touches `app.nutrition_targets`.
- **Suggested nutrition targets (`US-0042`):** `GET /v1/nutrition/targets/suggestion` reads `app.profiles.timezone` (`UTC` fallback) and `app.body_data` inside `AuthenticatedDb`, checks `age_years < 18` before missing fields (`weight_kg`, `height_cm`, `birth_year`, `activity_level`, `goal`), averages male/female BMR when `sex` is `null` or `prefer_not_to_say`, clamps to clinical floors (`1200`/`1350`/`1500 kcal`), logs only PostgreSQL `SQLSTATE` on DB failures -> generic `500`, returns zero raw body-data values, and never writes `app.nutrition_targets`.

## Side Effects

- Outbound `GET` `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` on cold cache, TTL expiry, or cooled-down unknown `kid`, plus `${OFF_BASE_URL}` (`/api/v2/product/{candidate}`, `/cgi/search.pl`) via `OpenFoodFactsClient`.
- Parameterized SQL via `AsyncConnectionPool` across `app.*`; health imports/deletes and nutrition user caps take `pg_advisory_xact_lock`, and health archive files are planned in `asyncio.to_thread`.
- `api.main` logs unhandled exceptions with redacted auth headers.

## Verification

From `apps/api/`: `uv run ruff check`, `uv run pytest -rs`.
