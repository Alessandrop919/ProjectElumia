# TASK-0316: API: remove a food from my list

- **ID:** `TASK-0316`
- **Tracking Issue:** `#465`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0315`
- **Size estimate:** `2 files / ~60 lines`
- **Planned PR:** 2/4

## Technical Objective

Add `DELETE /v1/nutrition/library/{off_code}`, which removes a library food from the user's list only (AC-7).

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `apps/api/src/api/routers/nutrition_library.py`; `apps/api/src/api/routers/nutrition_foods.py` (`delete_custom_food`)
- **Files to create / modify:** `apps/api/src/api/routers/nutrition_library.py`, `apps/api/src/api/README.md`; tests `apps/api/tests/test_nutrition_library.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Validate the code with the existing rule and delete the caller's row; `404` when there is none.
2. Regenerate the client and update the contract.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** Tests show that the library row, diary entries, and Saved Meals remain, that another user's list does not change, and that logging the food again puts it back.

## Security and Data Impact

- **Data / Auth / Storage:** reads and writes only the caller's data through JWT checks and RLS; inputs are validated.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 1; 0 Must fix, 0 Should fix, 1 Nice to have)
