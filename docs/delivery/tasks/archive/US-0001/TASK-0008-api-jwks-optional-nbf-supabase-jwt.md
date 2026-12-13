# TASK-0008: Fix FastAPI ES256 JWKS Verification Rejecting Real Supabase JWTs Without Optional `nbf` Claim

- **ID:** `TASK-0008`
- **Tracking Issue:** `#12`
- **Parent User Story:** `US-0001` (`#3`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Fix a live-integration authentication bug discovered during browser QA of `US-0001`: `JWKSClient.verify_token` in `apps/api/src/api/auth/jwks.py` currently passes `options={"require": ["exp", "nbf", "sub"], ...}` to `jwt.decode`. Real Supabase GoTrue `ES256` access tokens include `exp`, `iat`, and `sub`, and do **not** include the optional RFC 7519 `nbf` claim. As a result, every real Supabase access token issued during PKCE email verification or email/password sign-in is rejected by `GET /v1/me` with `401 Unauthorized`, triggering immediate client-side local sign-out.

Update `JWKSClient.verify_token` to require `["exp", "sub"]` while keeping `"verify_nbf": True` so that `nbf` is still strictly validated whenever present, and add regression unit tests covering both Supabase-shaped JWTs without `nbf` and future-`nbf` rejection when `nbf` is present.

## File Scope

- **Files to read before starting:**
  - `AGENTS.md`
  - `apps/api/README.md`
  - `apps/api/src/api/README.md`
  - `docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md`
  - `apps/api/src/api/auth/jwks.py`
  - `apps/api/tests/test_auth_jwks.py`
- **Files to create / modify:**
  - `apps/api/src/api/auth/jwks.py`
  - `apps/api/tests/test_auth_jwks.py`
- **Files NOT to touch:**
  - `apps/mobile/**`
  - `packages/api-client/**`
  - `supabase/**`
  - `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`

## Execution Plan

1. In `apps/api/src/api/auth/jwks.py`, change `options["require"]` in `JWKSClient.verify_token` from `["exp", "nbf", "sub"]` to `["exp", "sub"]`, preserving `"verify_signature": True`, `"verify_exp": True`, `"verify_nbf": True`, `"verify_iss": True`, `"verify_aud": True`, `algorithms=["ES256"]`, `leeway=30`, `role == "authenticated"`, and UUID `sub` validation.
2. In `apps/api/tests/test_auth_jwks.py`, add a regression test verifying that a valid Supabase-shaped `ES256` JWT containing `exp`, `iat`, `sub`, `aud`, `iss`, `role` and **omitting `nbf`** is accepted and returns the expected `AuthenticatedUser`.
3. Verify existing tests still assert rejection of tokens with a future `nbf` claim (when present), expired `exp`, missing `exp`/`sub`, wrong `alg` (e.g., `HS256`), wrong `iss`/`aud`/`role`, and unknown `kid`.
4. Run all `apps/api` verification checks (`ruff`, `pytest -rs`, and OpenAPI drift check).

## Verification and Test Plan

- **Commands to run (inside `apps/api/`):**
  - `uv run ruff check`
  - `uv run pytest -rs`
  - `uv run python scripts/export_openapi.py --check`
- **Expected verification outcomes:**
  - Zero `ruff` lint errors.
  - All `pytest` unit tests pass, including the new regression test for Supabase-shaped JWTs without `nbf` and existing future-`nbf` rejection tests (plus RLS integration tests when local Supabase PostgreSQL on `127.0.0.1:54322` is running).
  - OpenAPI export check reports zero drift.

## Security and Data Impact

- **Data / Auth / Storage:** Tightly scoped change to JWT claim requirement in `apps/api/src/api/auth/jwks.py`. Keeps `ES256`-only algorithm pinning, JWKS signature verification, `exp`, `iss`, `aud`, `role == "authenticated"`, UUID `sub`, and optional `nbf` validation (`verify_nbf: True`) intact. No PostgreSQL schema, RLS policy, or Supabase Auth config changes.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** None beyond ensuring `verify_nbf: True` remains enabled so tokens that do carry a future `nbf` are still rejected.
- **Rollback strategy:** Revert `apps/api/src/api/auth/jwks.py` and `apps/api/tests/test_auth_jwks.py` prior to commit.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review completed: `PASS` (isolated `research` reviewer, zero blocking findings).
- [x] Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md).
