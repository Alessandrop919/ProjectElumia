# TASK-0109: Docs: EGM README Contracts Sync for Supabase, API & API Client (US-0020)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0109`
- **Tracking Issue:** `#163`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `TASK-0099`
- **Size estimate:** `5 files / ~120 lines`

## Technical Objective

Synchronize the EGM `README.md` contracts (`Interface`, `Invariants`, `Side Effects`, `Verification`) for `supabase/`, `apps/api/`, `apps/api/src/api/`, `apps/api/tests/`, and `packages/api-client/` to truthfully reflect the implemented `US-0020` nutrition migrations, `OpenFoodFactsClient`, routers, tests, and regenerated SDK operations without overwriting human notes (`AC-12`).

## File Scope

- **Files to read before starting:**
  - [docs/INDEX.md](../../../../INDEX.md)
  - [supabase/README.md](../../../../../supabase/README.md) and [packages/api-client/README.md](../../../../../packages/api-client/README.md)
  - [apps/api/README.md](../../../../../apps/api/README.md), [apps/api/src/api/README.md](../../../../../apps/api/src/api/README.md), and [apps/api/tests/README.md](../../../../../apps/api/tests/README.md)
- **Files to create / modify:**
  - Modify `supabase/README.md`
  - Modify `apps/api/README.md`
  - Modify `apps/api/src/api/README.md`
  - Modify `apps/api/tests/README.md`
  - Modify `packages/api-client/README.md`
- **Files NOT to touch:** `apps/mobile/README.md` (`TASK-0110`), `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`, source code.

## Execution Plan

1. Update `supabase/README.md` with the two new nutrition migrations (`20261220000001`, `20261220000002`), the 5 owner-only `FORCE RLS` tables, and zero-seed invariant.
2. Update `apps/api/README.md`, `apps/api/src/api/README.md`, and `apps/api/tests/README.md` with `OffSettings`, `OpenFoodFactsClient`, `nutrition_foods.py`, `nutrition_diary.py`, `saved_meals.py`, `schemas/nutrition.py`, `ExternalServiceUnavailableError`, and the new unit/RLS test modules.
3. Update `packages/api-client/README.md` with the 20 new nutrition OpenAPI routes and SDK functions.
4. Run `node scripts/verify-governance.mjs` to confirm all links and index entries pass.

## Verification and Test Plan

- **Commands to run:**
  - `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** `verify-governance: OK`; every updated `README.md` matches the verified files and exported symbols in the repo with zero broken links.

## Security and Data Impact

- **Data / Auth / Storage:** `none` (documentation contracts only).
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (no blocking findings; 1 `Nice to have` item logged on `#163`).
