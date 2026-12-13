# api (`apps/api`)

## Overview

Python/FastAPI backend workspace for the `ProjectElumia` monorepo, configured in `[pyproject.toml:project]` and managed with `uv` on Python 3.13 (`[.python-version:3.13]`). Implements the ASGI service (`GET /health`, `GET /v1/me`, `PUT /v1/me/profile` including DiceBear `9.x` PNG avatar allowlist validation and Space Theme appearance preferences `theme_mode`, `dark_theme`, `light_theme`) with async `ES256` JWKS verification, bounded `psycopg_pool` connections executing under transaction-scoped PostgreSQL RLS, canonical `ErrorResponse` envelopes, and deterministic OpenAPI 3.1 export per [../../docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md](../../docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md). Repository-wide operational rules are defined in [../../AGENTS.md](../../AGENTS.md).

## Interface

- `[pyproject.toml:project]` — Python package manifest `api` (`version = "0.1.0"`, `requires-python = ">=3.13"`), runtime dependencies: `fastapi[standard]>=0.165.0`, `httpx>=0.29.0`, `psycopg-pool>=3.3.4`, `psycopg[binary]>=3.3.10`, `pydantic-settings>=2.16.3`, `pyjwt[crypto]>=2.15.1`, `tzdata>=2026.6`.
- `[pyproject.toml:build-system]` — `uv_build` backend (`uv_build>=0.13.10,<0.14.0`) packaging `src/api`.
- `[pyproject.toml:dependency-groups.dev]` — Development and verification dependencies (`pytest>=9.2.0`, `pytest-asyncio>=1.5.0`, `ruff>=0.17.6`).
- `[pyproject.toml:tool.fastapi]` — FastAPI CLI entrypoint `entrypoint = "api.main:app"`.
- `[pyproject.toml:tool.pytest.ini_options]` — Pytest configuration (`asyncio_mode = "auto"`, `asyncio_default_fixture_loop_scope = "function"`, `testpaths = ["tests"]`).
- `[.python-version:3.13]` — Pins local Python version to `3.13`.
- `[.env.example]` — Local environment template documenting `DATABASE_URL`, `TEST_ADMIN_DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE`, `JWKS_CACHE_TTL_SECONDS`, and `CORS_ORIGINS`.
- `[scripts/export_openapi.py]` — CLI script (`--output`, `--check`) that deterministically exports `app.openapi()` to `packages/api-client/openapi.json` without requiring `.env` variables.
- `src`: [./src/README.md](./src/README.md) — `src/` package layout containing the `api` FastAPI package (`src/api/`).
- `tests`: [./tests/README.md](./tests/README.md) — Automated `pytest` unit and local Supabase RLS integration test suite (`tests/`).

## Invariants

- `[pyproject.toml:project.requires-python]` — Runtime requires Python `>=3.13` (matching `[.python-version:3.13]`).
- `[../../AGENTS.md]` — Python dependencies must be managed exclusively with `uv` via `pyproject.toml` and `uv.lock`; adding or upgrading libraries requires documented technical rationale and explicit human approval.
- `[../../AGENTS.md]` — Redis, dedicated asynchronous workers, and microservices are excluded from initial scope without an `Accepted` ADR; inventing unapproved endpoints or domain entities is prohibited.
- `[../../AGENTS.md]` / `[ADR-0001]` — Mandatory Pydantic validation at API boundaries, `ES256`-only JWKS token verification prior to any DB checkout, fail-closed transaction-scoped RLS (`elumia_api` -> `SET LOCAL ROLE authenticated`), redacted credential headers in unhandled-exception logs, and strict prohibition against committing or exposing `.env` files or secrets.
- **Zero-env OpenAPI export:** importing `api.main:app` reads only `CorsSettings` (`cors_origins = []` default); full runtime `Settings`, `JWKSClient`, and `AsyncConnectionPool` initialize lazily inside ASGI `lifespan`.
- **No backend avatar proxying:** FastAPI validates and canonically reconstructs DiceBear `9.x` PNG URLs locally without making outbound HTTP requests to `api.dicebear.com`.

## Side Effects

- **Network:** during ASGI lifespan, fetches JWKS JSON from `${SUPABASE_URL}/auth/v1/.well-known/jwks.json` via `httpx.AsyncClient` and connects to PostgreSQL via `DATABASE_URL` (`psycopg_pool.AsyncConnectionPool`, `prepare_threshold=None`, `statement_timeout=5000`).
- **Filesystem:** running `scripts/export_openapi.py` (without `--check`) writes `packages/api-client/openapi.json` (UTF-8, LF).

## Verification

- Run lint check (from `apps/api/`): `uv run ruff check`
- Run test suite (from `apps/api/`): `uv run pytest -rs` (runs in-memory unit tests plus `test_rls_integration.py` when local Supabase PostgreSQL on `127.0.0.1:54322` is reachable; `-rs` reports any skipped integration tests truthfully).
- Verify OpenAPI export drift (from `apps/api/`): `uv run python scripts/export_openapi.py --check`
