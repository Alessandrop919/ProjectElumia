# TASK-0317: API: search the library before Open Food Facts

- **ID:** `TASK-0317`
- **Tracking Issue:** `#466`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0314`
- **Size estimate:** `2 files / ~110 lines`
- **Planned PR:** 3/4

## Technical Objective

Food search returns library matches before Open Food Facts results, without duplicates (AC-5). Custom foods keep their own request, as today.

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `apps/api/src/api/routers/nutrition_foods.py` (`search_open_food_facts`); `apps/api/src/api/services/food_catalog.py`; `apps/mobile/src/features/nutrition/FoodLookupSections.tsx` (order of the sections)
- **Files to create / modify:** `apps/api/src/api/routers/nutrition_foods.py`, `apps/api/src/api/services/food_catalog.py`; tests `apps/api/tests/test_nutrition_foods.py`, `apps/api/tests/test_food_catalog.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Search name and brand in the library with bound parameters and escaped wildcards, then close the connection.
2. Join the Open Food Facts results, dropping the codes already found, within the requested limit.
3. When Open Food Facts fails and the library has matches, return them; with no match keep today's error.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** Tests cover order, duplicates, limit, `%` and `_` in the text, and Open Food Facts down with and without matches. Results that are not used are not stored.

## Security and Data Impact

- **Data / Auth / Storage:** reads and writes only the caller's data through JWT checks and RLS; inputs are validated.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 1; 0 Must fix, 0 Should fix, 2 Nice to have)
- Deviations to assess: library matches are ordered by `lower(food_name), off_code`; 12- and 13-digit forms count as one code, also between two library rows; Open Food Facts is still called when the library fills `limit`; library rows are deduplicated after the SQL `LIMIT`; `apps/api/src/api/README.md` was edited.
