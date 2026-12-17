# api (`apps/api/src/api`)

## Overview

Core Python package of the `ProjectElumia` backend (`apps/api/src/api/`), built via `uv_build` and registered as the FastAPI CLI entrypoint (`[../../pyproject.toml:tool.fastapi.entrypoint="api.main:app"]`). Exposes the ASGI application factory, lazy runtime `lifespan`, CORS middleware, canonical error handlers, `ES256` JWKS verification, transaction-scoped `psycopg_pool` RLS dependency, `/v1/me` endpoints (including DiceBear `9.x` PNG allowlist reconstruction and Space Theme appearance preferences), the `US-0004` `/v1/exercises` and `/v1/workouts` endpoints, and the `US-0005` `/v1/workout-templates` endpoints.

## Interface

- `[__init__.py]` — Package marker module for `api`.
- `[main.py:app]` / `[main.py:create_app]` — `FastAPI(title="ProjectElumia API", lifespan=lifespan)` application factory and default ASGI instance:
  - Registers `CORSMiddleware` (`allow_origins` from `CorsSettings().cors_origins`, `allow_credentials=False`, `allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"]`, `allow_headers=["Authorization", "Content-Type"]`).
  - Registers canonical `ErrorResponse` exception handlers for `ApiError`, `RequestValidationError` (`422` `validation_error`), and unhandled `Exception` (`500` `internal_error` with redacted `authorization`, `cookie`, and `proxy-authorization` headers in logs).
  - Binds `GET /health` (`health_check` -> `{"status": "ok"}`) and includes the `me`, `exercises`, `workouts`, and `workout_templates` routers.
- `[main.py:lifespan]` — Async lifespan context manager lazily loading `Settings`, `JWKSClient`, and `AsyncConnectionPool` into `app.state` (preserving pre-injected test doubles) and closing resources it created on shutdown.
- `[config.py:CorsSettings]` / `[config.py:Settings]` — Pydantic Settings models (`env_file=".env"`, `extra="ignore"`):
  - `CorsSettings`: `cors_origins: list[str] = []`.
  - `Settings`: `database_url`, `supabase_url`, `supabase_jwt_issuer`, `supabase_jwt_audience="authenticated"`, `jwks_cache_ttl_seconds=600`, `jwks_unknown_kid_cooldown_seconds=60`, `db_pool_min_size=1`, `db_pool_max_size=10`, `db_pool_timeout_seconds=5.0`, and computed property `jwks_url`.
- `[auth/jwks.py:JWKSClient]` / `[auth/jwks.py:AuthenticatedUser]` — Async `ES256`-only JWT verifier using `httpx.AsyncClient` + `jwt.PyJWKSet` with `asyncio.Lock` singleflight refresh, TTL cache, unknown-`kid` cooldown, `leeway=30`, required `exp`, `sub` (UUID), `iss`, `aud`, and `role == "authenticated"` validation, plus optional `nbf` verification when present.
- `[auth/dependencies.py:get_current_user]` — FastAPI dependency extracting and validating the `Authorization: Bearer <token>` header via `app.state.jwks_client` before any DB pool checkout.
- `[db/session.py:create_db_pool]` / `[db/session.py:get_authenticated_db]` — Builds a bounded `AsyncConnectionPool` (`prepare_threshold=None`, `options="-c statement_timeout=5000"`) and yields a transaction-scoped connection after setting `request.jwt.claims`, `request.jwt.claim.sub` (`is_local=true`), and `SET LOCAL ROLE authenticated`. Routes depend on it through `AuthenticatedDb` (`scope="function"`), so the transaction commits before the response is sent.
- `[routers/me.py:router]` — `/v1` router (`tags=["me"]`, documented `401`/`422`/`500`/`503` `ErrorResponse` models):
  - `GET /v1/me` (`get_me`, `operation_id="getMe"`) -> `MeResponse` (`onboarding_state="needs_profile"` when no `app.profiles` row exists, `"completed"` otherwise).
  - `PUT /v1/me/profile` (`upsert_my_profile`, `operation_id="upsertMyProfile"`) -> atomic `INSERT ... ON CONFLICT (id) DO UPDATE` preserving omitted optional fields (`locale`, `timezone`, `unit_system`, `avatar_url`, `theme_mode`, `dark_theme`, `light_theme`) via `COALESCE` on update; on `INSERT`, automatically mints a per-user `bottts-neutral` DiceBear `9.x` PNG URL with a random 16-char hex seed (`secrets.token_hex(8)`) when `avatar_url` is omitted, and defaults `locale='en'`, `timezone='UTC'`, `unit_system='metric'`, `theme_mode='system'`, `dark_theme='umbra'`, `light_theme='aphelion'`.
- `[routers/exercises.py:router]` — `/v1/exercises`:
  - `GET /v1/exercises` (`listExercises`) — catalog rows first, then custom, by name; filters `modality`, `muscle_group`, `scope` (`all` | `catalog` | `custom`), `search` (max 120 chars, `ILIKE` wildcards escaped). Each row carries `is_custom` and `is_in_use` (used by a session set or a template set).
  - `POST /v1/exercises` (`createExercise`, `201`), `PUT /v1/exercises/{exercise_id}` (`updateExercise`), `DELETE /v1/exercises/{exercise_id}` (`deleteExercise`, `204`) — `403` for catalog rows, `404` for missing or other users' rows, `409` for a duplicate name, a modality change on a used exercise, or deleting a used exercise.
- `[routers/workouts.py:router]` — `/v1/workouts`:
  - `GET /v1/workouts` (`listWorkouts`) — newest first; `session_type` (`all` | `strength` | `cardio` | `hybrid`), `limit` (1–100, default 20), `offset`; returns `total`, `has_more`, and per-exercise summaries.
  - `POST /v1/workouts` (`createWorkout`, `201`; optional `template_id` records the origin template, and an unavailable template is stored as `NULL` instead of failing the save), `GET` / `PUT` / `DELETE /v1/workouts/{session_id}` (`getWorkout`, `updateWorkout`, `deleteWorkout`) — `PUT` replaces the session and all its sets (omitted `duration_seconds`/`notes` are cleared, omitted `performed_at` is kept); missing or other users' sessions are `404`.
  - `POST /v1/workouts/{session_id}/duplicate` (`duplicateWorkout`, `201`) — atomically clones session and sets; optional `title` / `performed_at` overrides (default: source title, now); the origin template is kept only while it still exists.
  - `GET /v1/workouts/summary` (`getWorkoutSummary`) — Monday-to-Sunday totals in the profile `timezone` (fallback `UTC`), `weekly_streak_weeks`, `pr_count_this_week`, and `last_session`.
- `[routers/exercise_references.py:resolve_exercise_modalities]` — Shared by session and template writes: resolves each referenced exercise's modality, locks custom ones `FOR KEY SHARE`, and reports inaccessible ids as a `422` `validation_error` with per-`loc` details.
- `[routers/workout_templates.py:router]` — `/v1/workout-templates` (`tags=["workout-templates"]`):
  - `GET /v1/workout-templates` (`listWorkoutTemplates`) — most recently used first (`last_used_at DESC NULLS LAST`, then newest), each with `set_count` and per-exercise summaries.
  - `POST /v1/workout-templates` (`createWorkoutTemplate`, `201`) — at most 50 templates per user (`409`, serialized by a per-user advisory lock) and a name unique per user case-insensitively (`409`).
  - `GET` / `PUT` / `DELETE /v1/workout-templates/{template_id}` (`getWorkoutTemplate`, `updateWorkoutTemplate`, `deleteWorkoutTemplate`, `204`) — `PUT` replaces the name and all sets; missing or other users' templates are `404`. Detail responses carry `suggested_weight_kg` per strength set, taken from the caller's most recent session containing the exercise (matched by block occurrence, then by set).
- `[schemas/exercises.py]` — `ExerciseResponse`, `ExerciseWriteRequest` (`extra="forbid"`, trimmed `name` 1–80 chars without control characters) and the `Modality`, `MuscleGroup`, `Equipment`, `ExerciseScope` aliases.
- `[schemas/workouts.py]` — Strict session/set request models (`extra="forbid"`, 1–200 sets, strength or cardio fields but never both, `rpe` in 0.5 steps, timezone-aware `performed_at` at most 5 minutes in the future; `WorkoutSessionCreateRequest` adds `template_id`) and history, detail (with `template_id`), and summary response models.
- `[schemas/workout_templates.py]` — `WorkoutTemplateWriteRequest` (`extra="forbid"`, trimmed `name` 1–80 chars, 1–200 exercise blocks with at most 200 sets in total, each set a strength repetition target or a cardio duration/distance target; an equal `target_reps_max` is normalized to `null`) and `WorkoutTemplateDetailResponse`, `WorkoutTemplateSummaryResponse`, and their set/exercise models.
- `[schemas/profile.py]` — Pydantic models `ProfileResponse`, `MeResponse`, `ProfileUpsertRequest` (`extra="forbid"`, trimmed `display_name` 1–80 chars, BCP-47-like `locale`, IANA `timezone` via `zoneinfo.available_timezones()`, `unit_system` `"metric" | "imperial"`, `avatar_url` max 200 chars validated/reconstructed via `validate_and_normalize_dicebear_url`, `theme_mode` `"system" | "light" | "dark"`, `dark_theme` `"umbra" | "betelgeuse" | "cassiopeia" | "europa" | "kepler"`, `light_theme` `"aphelion" | "solstice" | "lyra" | "aurora" | "ares"`, explicit `null` rejected with `422` for all optional fields via `_OPTIONAL_NON_NULL_FIELDS`), type aliases (`OnboardingState`, `UnitSystem`, `ThemeMode`, `DarkTheme`, `LightTheme`, `DiceBearStyle`), `APPROVED_DICEBEAR_STYLES` (6-style allowlist: `bottts-neutral`, `lorelei`, `pixel-art`, `thumbs`, `shapes`, `identicon`), `DEFAULT_AVATAR_STYLE = "bottts-neutral"`, `generate_avatar_seed()`, and `build_dicebear_avatar_url()`.
- `[schemas/errors.py]` — Canonical error envelope models `ErrorDetail`, `ErrorResponse`, and typed exceptions `ApiError`, `UnauthorizedError` (`401`), `ForbiddenError` (`403`), `NotFoundError` (`404`), `ConflictError` (`409`), and `AuthServiceUnavailableError` (`503`).

## Invariants

- **Auth before DB:** `get_current_user` always executes before `get_authenticated_db`; unauthenticated (`401`) or JWKS-unavailable (`503`) requests never check out a database connection.
- **Strict ES256 & claim enforcement:** symmetric (`HS256`), `none`, missing-`kid`, invalid-signature, wrong-`iss`/`aud`/`role`, or non-UUID `sub` tokens are rejected with `UnauthorizedError` (`401`); upstream JWKS transport/parse errors map to `AuthServiceUnavailableError` (`503`).
- **Transaction-scoped RLS reset:** every authenticated DB operation runs inside `conn.transaction()` with `set_config(..., true)` and `SET LOCAL ROLE authenticated`, preventing cross-request claim leakage across pooled connections.
- **Strict DiceBear `9.x` allowlist & server-side reconstruction:** `validate_and_normalize_dicebear_url` rejects `> 200`-char strings, `"#"`, whitespace/control characters, non-`https` schemes, non-`api.dicebear.com` authorities (including userinfo/port), non-`/9.x/<approved-style>/png` paths, disallowed query keys, invalid `seed` (`^[A-Za-z0-9_-]{1,64}$`), or `size != "128"`, and reconstructs the canonical `https://api.dicebear.com/9.x/<style>/png?seed=<seed>&size=128` URL from validated tokens without ever fetching `api.dicebear.com` server-side.
- **Derived PR:** per exercise exactly one of the caller's sets is the record — strength: highest non-zero `weight_kg`, then most `reps`; cardio: longest non-zero `distance_km`, then shortest duration (without distance, longest duration); remaining ties go to the earliest. It is computed at read time, never stored.
- **Template targets & suggestions:** a template set holds either strength or cardio targets, never both; each block's exercise must match the set modality; `suggested_weight_kg` is advisory and read-only, never persisted.
- **Log & response sanitization:** unhandled exceptions never expose internal stack traces, secrets, or Bearer tokens in responses or logs.

## Side Effects

- Outbound async HTTP `GET` to `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` on cold cache, TTL expiry, or cooled-down unknown `kid`.
- Parameterized SQL `SELECT` and `INSERT ... ON CONFLICT DO UPDATE` queries against `app.profiles` via `AsyncConnectionPool`.
- Parameterized SQL reads, inserts, updates, and deletes against `app.exercises`, `app.workout_sessions`, `app.workout_sets`, `app.workout_templates`, and `app.workout_template_sets`.
- Structured `logging.getLogger("api.main").error(...)` emission on unhandled exceptions with credential headers redacted.

## Verification

- Run: `uv run ruff check` (from `apps/api/`)
- Run: `uv run pytest -rs` (from `apps/api/`)
