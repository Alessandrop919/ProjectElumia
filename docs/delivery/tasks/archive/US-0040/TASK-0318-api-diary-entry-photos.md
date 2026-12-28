# TASK-0318: API: food photos in diary entries

- **ID:** `TASK-0318`
- **Tracking Issue:** `#467`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0314`, `TASK-0315`
- **Size estimate:** `2 files / ~70 lines`
- **Planned PR:** 3/4

## Technical Objective

Diary entries return an optional `image_url` read from the library (AC-9; US-0041 AC-1).

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `apps/api/src/api/routers/nutrition_diary.py` (day query, `_row_to_entry`); `apps/api/src/api/schemas/nutrition.py` (diary entry)
- **Files to create / modify:** `apps/api/src/api/routers/nutrition_diary.py`, `apps/api/src/api/schemas/nutrition.py`; tests `apps/api/tests/test_nutrition_diary.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Join the library by food code when reading entries; `null` for custom foods and missing rows.
2. Do the same in the responses of create and update, so an entry has one shape.
3. Regenerate the client.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** Tests cover an entry with a photo, a custom food, and a code without a library row. Stored nutrition values do not change.

## Security and Data Impact

- **Data / Auth / Storage:** reads and writes only the caller's data through JWT checks and RLS; inputs are validated.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 1; no findings)
- Deviations to assess: the photo is read by a scalar subquery, not a `JOIN`; the response column list is separate from `_ENTRY_COLUMNS`, which `observatory.py` imports; `apps/api/tests/test_saved_meals.py` (outside File Scope) got one column in a fake row; `apps/api/tests/test_rls_integration_nutrition.py` gained cases; Saved Meal apply also returns `image_url`; a first log can return `image_url: null` until the background download ends.
