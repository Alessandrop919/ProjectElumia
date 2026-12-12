# tests (`apps/api/tests`)

## Overview

Automated `pytest` verification suite for the `ProjectElumia` FastAPI backend (`apps/api/`), configured via `[../pyproject.toml:tool.pytest.ini_options]` (`asyncio_mode = "auto"`, `testpaths = ["tests"]`). Covers health checks, `ES256` JWKS verification and caching/cooldown behavior, `/v1/me` and `/v1/me/profile` endpoint semantics, OpenAPI deterministic export, and local Supabase PostgreSQL RLS integration.

## Interface

- `[conftest.py]` — Shared fixtures and helpers: ephemeral `ES256KeyPair` (`generate_es256_keypair`, `make_es256_token`), deterministic `FakeClock`, `jwks_transport_factory` (`httpx.MockTransport`), local Postgres TCP reachability probe (`is_local_supabase_postgres_reachable`), and ephemeral `auth.users` seed/cleanup helpers (`seed_auth_user`, `delete_auth_user`).
- `[test_health.py]` — Verifies `GET /health` returns HTTP `200` and `{"status": "ok"}`.
- `[test_auth_jwks.py]` — Unit tests for `CorsSettings`, `Settings.jwks_url`, `create_db_pool`, `JWKSClient` TTL caching, 30s clock-skew leeway, key rotation and 60s unknown-`kid` cooldown, `HS256`/`none`/invalid-claim/tampered-signature `401` rejections, `asyncio.Lock` singleflight deduplication, upstream `503` mapping, and `get_current_user` -> `get_authenticated_db` dependency order.
- `[test_me_endpoints.py]` — Unit tests using in-memory `_FakePool` for `GET /v1/me` (`needs_profile` vs `completed`), `PUT /v1/me/profile` create-with-defaults and partial-update preservation, `422` `ErrorResponse` payload validation, `401`/`503` zero-DB-checkout guarantees, sanitized `500` responses with `[REDACTED]` Authorization log scrubbing, CORS preflight enforcement, and `scripts/export_openapi.py` deterministic export / `--check` drift detection with zero API env vars.
- `[test_rls_integration.py]` — Local Supabase PostgreSQL integration tests (guarded by `pytest.mark.skipif(not is_local_supabase_postgres_reachable())`): verifies `elumia_api` fails closed with `InsufficientPrivilege` without `SET LOCAL ROLE authenticated`, cross-user RLS isolation (`SELECT`/`UPDATE`), `updated_at` trigger advancement, `ON DELETE CASCADE` from `auth.users`, and zero claim leakage across single-connection (`max_size=1`) pool reuse.

## Invariants

- Unit test modules (`test_health.py`, `test_auth_jwks.py`, `test_me_endpoints.py`) run completely in-memory with zero external network or database dependencies.
- Integration tests in `test_rls_integration.py` seed ephemeral `auth.users` rows via `TEST_ADMIN_DATABASE_URL` and always delete them in `finally:` blocks (cascading to `app.profiles`); when local Supabase PostgreSQL (`127.0.0.1:54322`) is unreachable, they skip cleanly and are reported explicitly when run with `-rs`.

## Side Effects

- `test_me_endpoints.py` invokes `scripts/export_openapi.py` in a subprocess writing to pytest's ephemeral `tmp_path`.
- `test_rls_integration.py` (when local Supabase is reachable) inserts and cleans up ephemeral rows in local `auth.users` and `app.profiles`.

## Verification

- Run: `uv run ruff check` (from `apps/api/`)
- Run: `uv run pytest -rs` (from `apps/api/`)
