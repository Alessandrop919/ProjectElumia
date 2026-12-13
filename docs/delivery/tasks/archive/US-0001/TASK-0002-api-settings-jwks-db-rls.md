# TASK-0002: FastAPI Settings, Bounded Async ES256 JWKS Verifier, and `psycopg_pool` RLS Transaction Dependency

- **ID:** `TASK-0002`
- **Tracking Issue:** `#5`
- **Parent User Story:** [US-0001](../../../../requirements/user-stories/US-0001-auth-onboarding-profile.md) (`#3`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** [TASK-0001](TASK-0001-supabase-auth-profiles-rls.md) (`#4`), [ADR-0001](../../../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`)

## Technical Objective

Implement the core backend security and database infrastructure of Wave 2 ([v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md)): add the approved Python runtime dependencies via `uv`, define `CorsSettings` and `Settings` (`pydantic-settings`), define canonical `ErrorResponse` schemas/exceptions, implement bounded async `ES256` JWKS verification (`httpx` + `PyJWKSet` with singleflight lock, 10-minute TTL, and 60-second unknown-`kid` cooldown), implement the async `psycopg_pool` + transaction-scoped RLS dependency (`SET LOCAL ROLE authenticated`), and cover all JWT/JWKS failure modes with unit tests.

## File Scope

- **Files to read before starting:**
  - [AGENTS.md](../../../../../AGENTS.md)
  - [apps/api/README.md](../../../../../apps/api/README.md), [apps/api/src/api/README.md](../../../../../apps/api/src/api/README.md), [apps/api/tests/README.md](../../../../../apps/api/tests/README.md)
  - [v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md) (Backend API Layer + Wave 2 items 5–10 & 14)
  - [ADR-0001-auth-jwks-psycopg-rls.md](../../../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md)
  - `apps/api/pyproject.toml`, `apps/api/src/api/main.py`, `apps/api/tests/test_health.py`
  - `supabase/seed.sql` (to align the local development `elumia_api` password in `apps/api/.env.example`)
- **Files to create / modify:**
  - `apps/api/pyproject.toml` (modify)
  - `apps/api/uv.lock` (modify via `uv`)
  - `apps/api/.env.example` (create)
  - `apps/api/src/api/config.py` (create)
  - `apps/api/src/api/schemas/__init__.py` (create)
  - `apps/api/src/api/schemas/errors.py` (create)
  - `apps/api/src/api/auth/__init__.py` (create)
  - `apps/api/src/api/auth/jwks.py` (create)
  - `apps/api/src/api/auth/dependencies.py` (create)
  - `apps/api/src/api/db/__init__.py` (create)
  - `apps/api/src/api/db/session.py` (create)
  - `apps/api/tests/conftest.py` (create)
  - `apps/api/tests/test_auth_jwks.py` (create)
- **Files NOT to touch:**
  - `apps/api/src/api/main.py` (wired in `TASK-0003` so `test_health.py` remains untouched here), `supabase/**`, `packages/api-client/**`, `apps/mobile/**`, `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`.

## Execution Plan

1. **Dependencies & Pytest Config (`apps/api/pyproject.toml` & `uv.lock`):**
   - From `apps/api/`, add runtime dependencies using `uv add "pyjwt[crypto]" "psycopg[binary]" psycopg-pool tzdata httpx` and remove the duplicate `httpx` entry from `[dependency-groups] dev` via `uv remove --dev httpx` (or clean manifest sync via `uv lock && uv sync`).
   - Add `asyncio_mode = "auto"` under `[tool.pytest.ini_options]`.
2. **Environment Template (`apps/api/.env.example`):**
   - Document non-secret local defaults: `DATABASE_URL` (connecting as `elumia_api` with the local seed password from `supabase/seed.sql` to `127.0.0.1:54322/postgres`), `TEST_ADMIN_DATABASE_URL` (`postgresql://postgres:postgres@127.0.0.1:54322/postgres`), `SUPABASE_URL=http://127.0.0.1:54321`, `SUPABASE_JWT_ISSUER=http://127.0.0.1:54321/auth/v1`, `SUPABASE_JWT_AUDIENCE=authenticated`, `JWKS_CACHE_TTL_SECONDS=600`, `CORS_ORIGINS=["http://localhost:8081","http://127.0.0.1:8081"]`. Never create or commit a real `.env` file in Git.
3. **Settings (`apps/api/src/api/config.py`):**
   - Implement `CorsSettings(BaseSettings)` (`cors_origins: list[str] = []`, `model_config = SettingsConfigDict(env_file=".env", extra="ignore")`).
   - Implement `Settings(BaseSettings)` (`env_file=".env"`, `extra="ignore"`) with `database_url: str`, `supabase_url: str`, `supabase_jwt_issuer: str`, `supabase_jwt_audience: str = "authenticated"`, `jwks_cache_ttl_seconds: int = 600`, `jwks_unknown_kid_cooldown_seconds: int = 60`, `db_pool_min_size: int = 1`, `db_pool_max_size: int = 10`, `db_pool_timeout_seconds: float = 5.0`, plus derived `jwks_url` property (`f"{self.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"`).
4. **Canonical Error Schema & Domain Exceptions (`apps/api/src/api/schemas/errors.py`):**
   - Define `ErrorDetail(code: str, message: str, details: list[Any] | dict[str, Any] | None = None)` and `ErrorResponse(error: ErrorDetail)`, plus typed exceptions (`ApiError` subclasses for `401 unauthorized` and `503 auth_service_unavailable`) reusable across auth dependencies and `main.py` exception handlers.
5. **Bounded Async JWKS Verifier & Auth Dependency (`apps/api/src/api/auth/`):**
   - Implement `AuthenticatedUser(user_id: UUID, role: str, aud: str, raw_claims: dict[str, Any])`.
   - Implement `JWKSClient` backed by a shared `httpx.AsyncClient(timeout=5.0)`, `jwt.PyJWKSet`, singleflight `asyncio.Lock`, monotonic 10-minute TTL (`600`s), and 60-second unknown-`kid` refetch cooldown.
   - Enforce `algorithms=["ES256"]`, `issuer=settings.supabase_jwt_issuer`, `audience=settings.supabase_jwt_audience`, `leeway=30`, `exp`/`nbf`/`sub` required, UUID `sub` parsing, and `claims.get("role") == "authenticated"`.
   - Map missing/malformed Bearer header, invalid alg (`HS256`/`none`), expired/not-yet-valid token, wrong `iss`/`aud`/`role`, non-UUID `sub`, or unresolved `kid` to `401` (`code="unauthorized"`). Map upstream `httpx` timeout/network/5xx/malformed-JWKS failures to `503` (`code="auth_service_unavailable"`).
   - Expose FastAPI dependency `get_current_user(request: Request) -> AuthenticatedUser` reading `request.app.state.jwks_client` before any DB dependency runs.
6. **Transaction-Scoped `psycopg_pool` & RLS Session (`apps/api/src/api/db/session.py`):**
   - Provide factory `create_db_pool(settings: Settings) -> AsyncConnectionPool` with `open=False`, `min_size`, `max_size`, `timeout`, and `kwargs={"prepare_threshold": None, "options": "-c statement_timeout=5000"}`.
   - Implement `get_authenticated_db(request: Request, user: AuthenticatedUser = Depends(get_current_user))` checking out a connection from `request.app.state.db_pool`, opening a non-autocommit transaction (`async with conn.transaction():`), binding `request.jwt.claims` (JSON string of `{"sub": str(user.user_id), "role": "authenticated", "aud": user.aud}`) and `request.jwt.claim.sub` (`str(user.user_id)`) via parameterized `SELECT pg_catalog.set_config('request.jwt.claims', %s, true), pg_catalog.set_config('request.jwt.claim.sub', %s, true)`, executing `SET LOCAL ROLE authenticated`, and yielding `conn`.
7. **Unit Tests (`apps/api/tests/conftest.py` & `apps/api/tests/test_auth_jwks.py`):**
   - Provide ephemeral `ES256` keypair and `httpx.MockTransport` JWKS fixtures in `conftest.py`.
   - Test valid `ES256` token verification, TTL cache hit (no second HTTP call), key rotation refetch on new `kid` after cooldown vs. 60-second unknown-`kid` flood protection (`401` without upstream HTTP refetch during cooldown), `HS256` token rejection (`401`), wrong `iss`/`aud`/`role != "authenticated"`/`exp`/missing Bearer (`401`), concurrent singleflight `asyncio.Lock` deduplication, and upstream JWKS timeout/500 mapping to `503` (`auth_service_unavailable`).

## Verification and Test Plan

- **Commands to run (from `apps/api/`):**
  - `uv run ruff check`
  - `uv run ruff format --check`
  - `uv run pytest`
- **Expected verification outcomes:**
  - Zero Ruff lint or formatting errors; all unit tests in `test_health.py` and `test_auth_jwks.py` pass without requiring a live PostgreSQL instance or `.env` file.
  - Covers `US-0001` `AC-3(c)` (`503` JWKS outage classification) and `AC-6` (`ES256` / claims validation and `401` rejection before DB checkout).

## Security and Data Impact

- **Data / Auth / Storage:** Enforces asymmetric `ES256` algorithm allow-list, singleflight/cooldown JWKS DoS protection, parameterized `set_config(..., true)` (zero SQL string interpolation), and fail-closed transaction-local `SET LOCAL ROLE authenticated`.
- **Dependencies introduced:** `pyjwt[crypto]`, `psycopg[binary]`, `psycopg-pool`, `tzdata`, and `httpx` (promoted from `dev` to runtime) in `apps/api/pyproject.toml`, approved by the user on `2026-12-12`.

## Risks and Rollback

- **Known risks:** Using `conn.execute("SET LOCAL ...")` outside `conn.transaction()` in `psycopg` v3 autocommit mode would silently discard transaction-local settings; `async with conn.transaction():` is mandatory.
- **Rollback strategy:** Revert `apps/api/pyproject.toml` and `apps/api/uv.lock` via `git checkout -- apps/api/pyproject.toml apps/api/uv.lock && uv sync` and remove the newly created modules under `apps/api/`.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- `[x]` Independent review completed: `PASS` (isolated reviewer verified ES256 JWKS singleflight/cooldown, RLS transaction dependency, scope, and 29 passing tests).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md).
