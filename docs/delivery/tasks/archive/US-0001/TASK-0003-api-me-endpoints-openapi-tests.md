# TASK-0003: FastAPI `/v1/me` and `PUT /v1/me/profile` Endpoints, App Lifespan/CORS/Error Wiring, OpenAPI Export, and RLS Integration Tests

- **ID:** `TASK-0003`
- **Tracking Issue:** `#6`
- **Parent User Story:** [US-0001](../../../../requirements/user-stories/US-0001-auth-onboarding-profile.md) (`#3`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** [TASK-0002](TASK-0002-api-settings-jwks-db-rls.md) (`#5`), [ADR-0001](../../../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`)

## Technical Objective

Complete Wave 2 of [v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md): implement Pydantic v2 profile request/response models with strict validation (`extra="forbid"`, non-blank `display_name`, BCP-47-like `locale`, `zoneinfo` IANA `timezone`, `unit_system`, explicit-`null` rejection), implement `GET /v1/me` and atomic idempotent upsert `PUT /v1/me/profile`, wire `CORSMiddleware`, `lifespan`, and `ErrorResponse` exception handlers (scrubbing `Authorization` headers) in `apps/api/src/api/main.py`, add the zero-env deterministic `scripts/export_openapi.py` exporter, and verify endpoints and PostgreSQL RLS isolation with `pytest`.

## File Scope

- **Files to read before starting:**
  - [AGENTS.md](../../../../../AGENTS.md)
  - [apps/api/README.md](../../../../../apps/api/README.md), [apps/api/src/api/README.md](../../../../../apps/api/src/api/README.md), [apps/api/tests/README.md](../../../../../apps/api/tests/README.md)
  - [v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md) (Backend API Layer + API Request/Response Schemas + Error Taxonomy + Wave 2 items 10–14)
  - [ADR-0001-auth-jwks-psycopg-rls.md](../../../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md)
  - `apps/api/src/api/config.py`, `apps/api/src/api/schemas/errors.py`, `apps/api/src/api/auth/dependencies.py`, `apps/api/src/api/db/session.py`, `apps/api/src/api/main.py`
  - `supabase/migrations/20261202000001_create_app_profiles_and_rls.sql`
- **Files to create / modify:**
  - `apps/api/src/api/schemas/profile.py` (create)
  - `apps/api/src/api/schemas/__init__.py` (modify)
  - `apps/api/src/api/routers/__init__.py` (create)
  - `apps/api/src/api/routers/me.py` (create)
  - `apps/api/src/api/main.py` (modify)
  - `apps/api/scripts/export_openapi.py` (create)
  - `apps/api/tests/conftest.py` (modify)
  - `apps/api/tests/test_me_endpoints.py` (create)
  - `apps/api/tests/test_rls_integration.py` (create)
- **Files NOT to touch:**
  - `packages/api-client/**` (note: `packages/api-client/openapi.json` is generated and committed in `TASK-0004`), `supabase/**`, `apps/mobile/**`, `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`.

## Execution Plan

1. **Profile Schemas (`apps/api/src/api/schemas/profile.py`):**
   - Define `OnboardingState = Literal["needs_profile", "completed"]` and `UnitSystem = Literal["metric", "imperial"]`.
   - Define `ProfileResponse(display_name, locale, timezone, unit_system, created_at, updated_at)` and `MeResponse(user_id: UUID, profile: ProfileResponse | None, onboarding_state: OnboardingState)`.
   - Define `ProfileUpsertRequest` (`model_config = ConfigDict(extra="forbid")`):
     - `display_name: str` — trim whitespace and enforce length `1..80` (reject blank/whitespace-only with `422`).
     - Optional `locale: str | None = None`, `timezone: str | None = None`, `unit_system: UnitSystem | None = None` — add `@model_validator(mode="before")` rejecting explicit `null` (`None`) when any of `"locale"`, `"timezone"`, or `"unit_system"` is explicitly present in the input payload (`422`), while allowing omission.
     - Validate `locale` (trimmed length `2..35`, regex `^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$`) and `timezone` (trimmed length `1..64`, membership in `zoneinfo.available_timezones()`).
2. **Router (`/v1/me` in `apps/api/src/api/routers/me.py`):**
   - Configure `router = APIRouter(prefix="/v1", tags=["me"], responses={401: {"model": ErrorResponse}, 422: {"model": ErrorResponse}, 500: {"model": ErrorResponse}, 503: {"model": ErrorResponse}})`.
   - `GET /v1/me` (`operation_id="getMe"` or clean FastAPI name): query `SELECT display_name, locale, timezone, unit_system, created_at, updated_at FROM app.profiles WHERE id = %s` with `(user.user_id,)` on `get_authenticated_db`; return `MeResponse` with `onboarding_state="needs_profile"` when `profile is None` else `"completed"`.
   - `PUT /v1/me/profile` (`operation_id="upsertMyProfile"` or clean FastAPI name): execute parameterized atomic upsert:
     ```sql
     INSERT INTO app.profiles (id, display_name, locale, timezone, unit_system)
     VALUES (%s, %s, COALESCE(%s, 'en'), COALESCE(%s, 'UTC'), COALESCE(%s, 'metric'))
     ON CONFLICT (id) DO UPDATE SET
       display_name = EXCLUDED.display_name,
       locale = COALESCE(%s, app.profiles.locale),
       timezone = COALESCE(%s, app.profiles.timezone),
       unit_system = COALESCE(%s, app.profiles.unit_system)
     RETURNING display_name, locale, timezone, unit_system, created_at, updated_at
     ```
     and return `200 OK` with `MeResponse(user_id=user.user_id, profile=..., onboarding_state="completed")`.
3. **Application Entrypoint (`apps/api/src/api/main.py`):**
   - Read `CorsSettings()` at module/app construction and register `CORSMiddleware(allow_origins=cors_settings.cors_origins, allow_credentials=False, allow_methods=["GET", "PUT", "OPTIONS"], allow_headers=["Authorization", "Content-Type"])` when `cors_origins` is configured (or passing the list directly so OPTIONS preflights work for configured origins without requiring full `Settings` at import time).
   - Wire `lifespan(app)` initializing `Settings()`, `JWKSClient`, and `AsyncConnectionPool` (`await pool.open()`, `await pool.close()` and `await jwks_client.aclose()` on shutdown) onto `app.state` (skipping overwriting `app.state` fixtures if pre-injected by unit test helpers, or cleanly supporting FastAPI dependency/state overrides).
   - Register exception handlers returning `ErrorResponse` for `ApiError` (`401`, `503`), `RequestValidationError` (`422`, `code="validation_error"`), and unhandled `Exception` (`500`, `code="internal_error"`, logging without leaking stack traces to clients or `Authorization` headers to logs).
   - Mount `me.router` while preserving `GET /health`.
4. **OpenAPI Export Script (`apps/api/scripts/export_openapi.py`):**
   - Import `api.main:app` with zero environment variables required and write `json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n"` to `<repo_root>/packages/api-client/openapi.json` (supporting an optional `--check` or `--output` CLI flag so `TASK-0003` tests can verify export to `tmp_path` without dirtying `packages/api-client/`).
5. **Endpoint & PostgreSQL RLS Tests (`apps/api/tests/test_me_endpoints.py` & `test_rls_integration.py`):**
   - `test_me_endpoints.py`: test `GET /v1/me` (`needs_profile` vs `completed`), `PUT /v1/me/profile` creation with defaults vs partial update preserving omitted optional fields, `422` validation failures (blank/whitespace/>80 `display_name`, invalid `locale`, invalid IANA `timezone`, invalid `unit_system`, explicit `null` for optional keys, unknown extra field), `401` missing/invalid JWT without touching DB pool, `503` JWKS failure, `500` sanitized response without leaking secrets, and deterministic `app.openapi()` generation without `.env`.
   - `test_rls_integration.py`: connect against local Supabase (`DATABASE_URL` as `elumia_api` and `TEST_ADMIN_DATABASE_URL` as `postgres` to seed/delete ephemeral `auth.users` rows, skipping cleanly via `pytest.mark.skipif` with an explicit reason only when local Supabase PostgreSQL on `127.0.0.1:54322` is unreachable). Verify: (a) `elumia_api` query without `SET LOCAL ROLE authenticated` fails closed with `InsufficientPrivilege` (`permission denied`), (b) User A and User B isolation (`SELECT` and `UPDATE` across users affect 0 rows of the other user), (c) `updated_at` trigger advances on update, (d) deleting `auth.users` row cascades to `app.profiles`, and (e) consecutive requests on a `max_size=1` connection pool never leak `auth.uid()` or role context between User A and User B.

## Verification and Test Plan

- **Commands to run (from `apps/api/`):**
  - `uv run ruff check`
  - `uv run ruff format --check`
  - `uv run pytest -rs`
- **Expected verification outcomes:**
  - All Ruff checks and `pytest` unit + RLS integration tests pass (with zero unexpected skips when local Supabase from `TASK-0001` is running; report truthfully per [AGENTS.md](../../../../../AGENTS.md) if skipped due to Docker unavailability).
  - `app.openapi()` exports deterministically with zero environment variables loaded and exposes `ErrorResponse` on `422`.
  - Covers `US-0001` `AC-1`, `AC-2`, `AC-3`, `AC-4`, and `AC-6` backend and database requirements.

## Security and Data Impact

- **Data / Auth / Storage:** Enforces strict input validation (`extra="forbid"`, IANA timezone check, explicit-`null` rejection), `Authorization` header log scrubbing, sanitized `500` payloads, and end-to-end PostgreSQL `FORCE ROW LEVEL SECURITY` verification under `elumia_api`.
- **Dependencies introduced:** `none` beyond those added in `TASK-0002`.

## Risks and Rollback

- **Known risks:** `RequestValidationError.errors()` in Pydantic v2 may embed non-JSON-serializable `ctx` objects (such as `ValueError` instances from custom validators); sanitize `details` with `fastapi.encoders.jsonable_encoder` before returning `ErrorResponse`.
- **Rollback strategy:** Revert `apps/api/src/api/main.py`, `apps/api/src/api/schemas/__init__.py`, and `apps/api/tests/conftest.py`, and remove the new files created in this task.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- `[x]` Independent review completed: `PASS` (isolated reviewer verified `/v1/me`, `PUT /v1/me/profile`, validation, `main.py`, `export_openapi.py`, and tests; 3 live RLS integration tests skipped while Docker Desktop is unavailable).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md).
