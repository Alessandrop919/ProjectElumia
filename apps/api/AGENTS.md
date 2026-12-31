# Backend API Agent Instructions (`apps/api/AGENTS.md`)

This file specializes the root [AGENTS.md](../../AGENTS.md) for the Python/FastAPI backend in `apps/api/` without overriding repository-wide rules. If any conflict arises, stop and ask the user for resolution before editing files.

## Dependency & Environment Management

- Manage Python dependencies exclusively with `uv` via [pyproject.toml](pyproject.toml) and `uv.lock` on Python `3.13` (`.python-version`). Never use bare `pip` or introduce alternative lockfiles.
- Never add or upgrade libraries without documented rationale and explicit human approval.
- Excluded from initial scope without an `Accepted` ADR: Redis, dedicated asynchronous workers, and microservices.

## Commands

Run from `apps/api/`:

```bash
uv run ruff check                              # lint check
uv run pytest -rs                              # unit tests + local Supabase RLS integration tests (-rs reports skips truthfully)
uv run python scripts/export_openapi.py --check # verify OpenAPI 3.1 contract has zero drift
uv run uvicorn api.main:app --host 127.0.0.1 --port 8000 # local dev server (on Windows add --loop asyncio:SelectorEventLoop)
```

`ruff format` is not a repository check; do not run it or report it.

When changing FastAPI routes, request/response schemas, or error contracts:
1. Re-export the OpenAPI spec: `uv run python scripts/export_openapi.py`
2. Regenerate and rebuild `@elumia/api-client` (`pnpm --filter @elumia/api-client run generate`, then `pnpm --filter @elumia/api-client run build`) so `apps/mobile/` stays synchronized.

## Security, Auth & Database Invariants

Follow [ADR-0001](../../docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) and [apps/api/README.md](README.md):

- **Trust boundaries:** validate all inputs and outputs with Pydantic models and return canonical `ErrorResponse` envelopes.
- **Auth before DB:** verify `ES256` JWTs against Supabase JWKS prior to checking out any PostgreSQL connection.
- **Fail-closed RLS:** every authenticated query must execute inside a transaction on `psycopg_pool` that sets `request.jwt.claims` / `request.jwt.claim.sub` and runs `SET LOCAL ROLE authenticated`. Never bypass RLS or use a `service_role` key.
- **Zero-env OpenAPI export:** importing `api.main:app` must stay lazy (reading only `CorsSettings`); full `Settings`, `JWKSClient`, and `AsyncConnectionPool` initialize inside ASGI `lifespan`.
- **No backend avatar proxying:** validate and canonically reconstruct DiceBear `9.x` PNG URLs locally without outbound HTTP requests to `api.dicebear.com`.
- **Secrets & logs:** redact credential headers in unhandled-exception logs; never read to expose, print, or commit `.env` files.

## Verified Gotchas

- **Optional `nbf` claim in Supabase `ES256` JWTs (`TASK-0008`):** real Supabase `ES256` access tokens omit `nbf`. Keep `verify_nbf: True` when present, but never mark `nbf` as required in `JWKSClient.verify_token`.
- **Integration test truthfulness:** `tests/test_rls_integration*.py` skip when local Supabase PostgreSQL (`127.0.0.1:54322`) is unreachable; always run with `-rs` and report any skipped integration tests explicitly.
