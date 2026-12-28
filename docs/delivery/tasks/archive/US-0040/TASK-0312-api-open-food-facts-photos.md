# TASK-0312: API: food photos from Open Food Facts

- **ID:** `TASK-0312`
- **Tracking Issue:** `#461`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0309`
- **Size estimate:** `3 files / ~90 lines`
- **Planned PR:** 2/4

## Technical Objective

Request the front photo from Open Food Facts and return it as an optional `image_url` in food results (AC-9).

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `ADR-0005` (photos); `apps/api/src/api/services/open_food_facts.py` (`_FIELDS`, `normalize_off_product`); `apps/api/src/api/routers/nutrition_foods.py` (`_off_candidate`)
- **Files to create / modify:** `apps/api/src/api/services/open_food_facts.py`, `apps/api/src/api/schemas/nutrition.py`, `apps/api/src/api/routers/nutrition_foods.py`; tests `apps/api/tests/test_open_food_facts.py`, `apps/api/tests/test_nutrition_foods.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Add the small front photo to the requested fields.
2. Accept only `https` addresses on `images.openfoodfacts.org`, with a length limit; anything else becomes `null`.
3. Add the optional `image_url` to the food result and regenerate the client.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** Tests cover a valid photo, a missing one, another host, `http`, a port or user in the address, and an address that is too long. A bad photo never drops the food.

## Security and Data Impact

- **Data / Auth / Storage:** Validation of an address that comes from outside. No new outbound host for the API.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 1, zero findings)
