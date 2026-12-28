# TASK-0314: API: keep logged foods in the library

- **ID:** `TASK-0314`
- **Tracking Issue:** `#463`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0313`
- **Size estimate:** `3 files / ~150 lines`
- **Planned PR:** 2/4

## Technical Objective

Logging an Open Food Facts food, alone or through a Saved Meal, or saving it in a Saved Meal adds it to the personal list at once, and to the library from a server download (AC-2, AC-3, AC-7, AC-10).

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `ADR-0005` (download of logged foods); `apps/api/src/api/routers/nutrition_diary.py` (`create_nutrition_diary_entry`); `apps/api/src/api/routers/saved_meals.py` (create, update, `from-slot`, `apply`); `apps/api/src/api/services/food_catalog.py`
- **Files to create / modify:** `apps/api/src/api/routers/nutrition_diary.py`, `apps/api/src/api/routers/saved_meals.py`, `apps/api/src/api/services/food_catalog.py`; tests `apps/api/tests/test_nutrition_diary.py`, `apps/api/tests/test_saved_meals.py`, `apps/api/tests/test_food_catalog.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Write the personal list row, with its last use, in the same transaction as the entry or the Saved Meal, for every route that adds foods.
2. Download the food for the library as `ADR-0005` decides, only when it is missing or older than 30 days, and only through `lookup_barcode`.
3. Skip the download of a code that is not a valid barcode: `off_code` comes from the client and may be any text. Never build an address from it.
4. Ignore a failed download: the response of the user does not depend on it.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** A test sends false nutrition values and proves that the library does not contain them. Tests cover each route, a removed food that comes back, codes such as `../x` and one that is too short, Open Food Facts down, and a custom food that is not added.

## Security and Data Impact

- **Data / Auth / Storage:** Client values stay in the user's own rows. The client's code is validated before any outbound request.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 1; 0 Must fix, 0 Should fix, 1 Nice to have)
