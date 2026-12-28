# TASK-0315: API: list my foods

- **ID:** `TASK-0315`
- **Tracking Issue:** `#464`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0311`, `TASK-0312`
- **Size estimate:** `4 files / ~220 lines`
- **Planned PR:** 2/4

## Technical Objective

Add `GET /v1/nutrition/library`: the user's library and custom foods in one list, newest use first, with search and pagination (AC-7, AC-8).

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `ADR-0005` (personal list); `apps/api/src/api/routers/nutrition_foods.py` (`list_custom_foods`); `apps/api/src/api/schemas/nutrition.py` (food results); `apps/api/src/api/README.md`
- **Files to create / modify:** `apps/api/src/api/routers/nutrition_library.py` (new), `apps/api/src/api/schemas/nutrition.py`, `apps/api/src/api/main.py`, `apps/api/src/api/README.md`; tests `apps/api/tests/test_nutrition_library.py` (new), `apps/api/tests/test_rls_integration_nutrition.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Return each food with its source, code or custom id, values per 100 g, photo, and last use.
2. For a code without a library row, use the user's own latest diary or Saved Meal snapshot. Leave the food out when there is neither.
3. Reuse the search and pagination rules of `list_custom_foods`, with a stable order.
4. Register the router, regenerate the client, and update the contract.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** Tests cover both sources together, search, page limits, the snapshot fallback, an empty list, and two users.

## Security and Data Impact

- **Data / Auth / Storage:** Read-only, through RLS. The snapshot fallback reads only the caller's rows.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 1; 0 Must fix, 0 Should fix, 2 Nice to have)
- Deviations to assess: `GET /v1/nutrition/library` caps `offset` at `2147483647`, not at the `500` of `list_custom_foods`, because the merged list can exceed 500 rows and a 500 cap would leave rows unreachable while `has_more` stays `true`.
