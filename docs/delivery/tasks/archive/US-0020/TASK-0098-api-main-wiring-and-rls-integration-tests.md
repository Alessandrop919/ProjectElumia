# TASK-0098: API: FastAPI Lifespan OFF Wiring, Nutrition Router Registration & RLS Integration Tests

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0098`
- **Tracking Issue:** `#152`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0095`, `TASK-0096`, `TASK-0097`
- **Size estimate:** `1 file / ~60 lines`

## Technical Objective

Wire `OpenFoodFactsClient` lifecycle into `apps/api/src/api/main.py` (`lifespan`, preserving zero-env OpenAPI export and pre-injected offline `TestClient` compatibility), register `nutrition_foods_router`, `nutrition_diary_router`, and `saved_meals_router`, and add full local Supabase PostgreSQL `FORCE RLS` integration tests covering all 5 nutrition tables and Samsung Health isolation (`AC-1`, `AC-6`, `AC-11`, `AC-12`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 2.1 (`lifespan` wiring; lines 475–480) & Section 8 item 1 (lines 745–754)
  - [apps/api/src/api/main.py](../../../../../apps/api/src/api/main.py)
  - [apps/api/tests/test_rls_integration.py](../../../../../apps/api/tests/test_rls_integration.py)
- **Files to create / modify:**
  - Modify `apps/api/src/api/main.py`
  - Modify `apps/api/tests/test_rls_integration.py` *(test)*
- **Files NOT to touch:** `apps/api/src/api/routers/**`, `apps/api/src/api/services/**`, `supabase/**`, `packages/api-client/**`, `apps/mobile/**`.

## Execution Plan

1. Update `apps/api/src/api/main.py` `lifespan` to lazily construct `OpenFoodFactsClient.from_settings(OffSettings())` when `app.state.off_client` is unset and close/delete it on exit, leaving `if not (preinjected_jwks and preinjected_pool) and settings is None:` untouched.
2. Register `nutrition_foods_router`, `nutrition_diary_router`, and `saved_meals_router` on `app`.
3. Add PostgreSQL integration tests in `apps/api/tests/test_rls_integration.py` verifying: User A vs. B `FORCE RLS` isolation & fail-closed `elumia_api` across all 5 tables; cross-owner composite FK rejection; canonical `12 <-> 13` barcode unique index; `DELETE FROM app.custom_foods` `ON DELETE SET NULL (custom_food_id)` preserving snapshots; `DELETE FROM auth.users` cascade; advisory-lock cap checks; and Samsung Health `DELETE /v1/health/data` vs. nutrition isolation (`AC-11`).
4. Run `ruff`, full `pytest -rs` (against local Supabase), and verify `export_openapi.py` produces a clean OpenAPI 3.1 document without env vars.

## Verification and Test Plan

- **Commands to run:**
  - `uv run --directory apps/api ruff check`
  - `uv run --directory apps/api pytest -rs`
- **Expected verification outcomes:** Zero `ruff` errors; all unit tests and local Supabase `FORCE RLS` integration tests pass (report explicitly if local Supabase is stopped and integration tests skip). Note: `export_openapi.py --check` will intentionally detect new nutrition routes until `TASK-0099` regenerates `packages/api-client/openapi.json`.

## Security and Data Impact

- **Data / Auth / Storage:** Verifies end-to-end `FORCE ROW LEVEL SECURITY`, composite owner FKs, `ON DELETE SET NULL (custom_food_id)`, `auth.users` cascade, and Samsung Health domain isolation against PostgreSQL 17.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Eagerly instantiating `Settings()` inside `lifespan` when `preinjected_jwks` and `preinjected_pool` are set would break offline CI unit tests.
- **Rollback strategy:** Revert `apps/api/src/api/main.py` and the new tests in `apps/api/tests/test_rls_integration.py`.

## Review

- [x] Independent review verdict: `PASS` (round 2; resolved Should fix: OFF client now built before pool/JWKS; scope extended to 3 nutrition test files to drop duplicate `include_router` and avoid real OFF HTTPS in the missing-client test).
