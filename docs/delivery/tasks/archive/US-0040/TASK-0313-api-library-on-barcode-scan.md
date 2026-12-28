# TASK-0313: API: keep scanned foods in the library

- **ID:** `TASK-0313`
- **Tracking Issue:** `#462`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0311`, `TASK-0312`
- **Size estimate:** `2 files / ~200 lines`
- **Planned PR:** 2/4

## Technical Objective

A barcode lookup reads custom foods, then the library, then Open Food Facts, and keeps what it found in the library and in the personal list (AC-1, AC-3, AC-6).

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `ADR-0005`; `apps/api/src/api/routers/nutrition_foods.py` (`lookup_food_by_barcode`); `apps/api/src/api/services/open_food_facts.py` (`lookup_barcode`); `apps/api/src/api/db/session.py`
- **Files to create / modify:** `apps/api/src/api/services/food_catalog.py` (new), `apps/api/src/api/routers/nutrition_foods.py`; tests `apps/api/tests/test_food_catalog.py` (new), `apps/api/tests/test_nutrition_foods.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Add the library reads and writes in `food_catalog.py`, which accepts only foods normalized by the server.
2. Use a library row younger than 30 days without any HTTP request; otherwise download it again and fall back to the stored row on failure.
3. Hold no database connection during the HTTP request: read, close, download, open, write.
4. Match 12 and 13 digit codes as the lookup does today.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** Tests cover new, fresh, stale, and stale with Open Food Facts down, at 30 days and just over; a custom food that wins; two scans at once; and no connection held during HTTP.

## Security and Data Impact

- **Data / Auth / Storage:** Writes to a shared table through the path of `ADR-0005` only.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 1, zero findings)
