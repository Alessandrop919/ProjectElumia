# TASK-0094: API: Nutrition Pydantic Schemas, Validation & Derived Macro Math

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0094`
- **Tracking Issue:** `#148`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `none`
- **Size estimate:** `1 file / ~260 lines`

## Technical Objective

Create `apps/api/src/api/schemas/nutrition.py` defining all validated Pydantic request/response DTOs (`extra="forbid"` on every request model), string/barcode/date/numeric validators, and exact `Decimal` derived macro math helpers (`ROUND_HALF_UP` to 1 decimal) for `US-0020` (`AC-2`, `AC-3`, `AC-5`, `AC-8`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 2.4 (lines 540–583)
  - [apps/api/src/api/schemas/workouts.py](../../../../../apps/api/src/api/schemas/workouts.py) *(existing Pydantic style reference)*
- **Files to create / modify:**
  - Create `apps/api/src/api/schemas/nutrition.py`
  - Create `apps/api/tests/test_nutrition_schemas.py` *(test)*
- **Files NOT to touch:** `apps/api/src/api/main.py`, `apps/api/src/api/routers/**`, `apps/api/src/api/services/**`, `supabase/**`, `apps/mobile/**`.

## Execution Plan

1. Define `MealSlot`, `FoodSourceType`, common string/control-char/barcode/date (`2000-01-01..2100-12-31`) validators, and exact `Decimal` derived math helpers (`compute_entry_totals`, `sum_nutrition_totals`) summing unrounded `Decimal` contributions before `ROUND_HALF_UP` to 1 decimal.
2. Implement all Targets, Custom Foods, Food Search/Barcode, Diary Entry/Day/Summary, and Saved Meal request/response DTOs specified in Section 2.4, including `DiaryEntryItemInput` discriminated union, `UpdateNutritionDiaryEntryRequest` non-empty check, and `SavedMealItemInput` three-case mutual-exclusion validator.
3. Add targeted unit tests in `apps/api/tests/test_nutrition_schemas.py` verifying boundary values, `extra="forbid"`, control-character rejection, barcode normalization, and exact `Decimal` rollup rounding.

## Verification and Test Plan

- **Commands to run:**
  - `uv run --directory apps/api ruff check`
  - `uv run --directory apps/api pytest -rs tests/test_nutrition_schemas.py`
- **Expected verification outcomes:** Tests fail if unknown request fields pass, out-of-range targets/macros/quantities/dates are accepted, empty `UpdateNutritionDiaryEntryRequest` passes, invalid `SavedMealItemInput` combinations pass, or unrounded `Decimal` rollups drift from `ROUND_HALF_UP`.

## Security and Data Impact

- **Data / Auth / Storage:** Enforces strict input validation (`extra="forbid"`, numeric bounds, control-char stripping/rejection, GTIN format) at the FastAPI trust boundary.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Mismatched bounds between Pydantic and PostgreSQL `CHECK` constraints would surface `500` instead of `422`; cross-check every bound against Section 1.1 and 2.4.
- **Rollback strategy:** Delete `apps/api/src/api/schemas/nutrition.py` and `apps/api/tests/test_nutrition_schemas.py`.

## Review

- [x] Independent review verdict: `PASS` (Should fix on BARCODE_RE import judged intended per AGENTS.md reuse rule; no cycle today).
