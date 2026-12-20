# TASK-0097: API: Saved Meals Router (CRUD, From-Slot Capture & Apply Independent Copy)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0097`
- **Tracking Issue:** `#151`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0092`, `TASK-0094`
- **Size estimate:** `1 file / ~280 lines`

## Technical Objective

Implement `apps/api/src/api/routers/saved_meals.py` covering Saved Meals CRUD (`listSavedMeals`, `createSavedMeal`, `getSavedMeal`, `updateSavedMeal`, `deleteSavedMeal`), atomic slot capture (`createSavedMealFromSlot`), and independent-copy application (`applySavedMeal`) returning updated `NutritionDiaryDayResponse` (`AC-1`, `AC-5`, `AC-8`, `AC-9`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 2.3 (`saved_meals.py` rows) & 2.4 (`SavedMealItemInput` & advisory locks; lines 532–538, 569–583)
  - [apps/api/src/api/routers/workout_templates.py](../../../../../apps/api/src/api/routers/workout_templates.py) *(existing template CRUD and lock patterns)*
- **Files to create / modify:**
  - Create `apps/api/src/api/routers/saved_meals.py`
  - Create `apps/api/tests/test_saved_meals.py` *(test)*
- **Files NOT to touch:** `apps/api/src/api/main.py` (wired in `TASK-0098`), `apps/api/src/api/routers/nutrition_foods.py`, `apps/api/src/api/routers/nutrition_diary.py`, `supabase/**`.

## Execution Plan

1. Implement `GET /v1/nutrition/saved-meals`, `GET /v1/nutrition/saved-meals/{meal_id}`, `DELETE /v1/nutrition/saved-meals/{meal_id}`, and `POST`/`PUT` Saved Meal handlers handling all three `SavedMealItemInput` cases (live custom food `FOR KEY SHARE`, preserved custom snapshot degrading deleted `custom_food_id` to `None`, and OFF snapshot), enforcing `<= 100` meals/user via advisory lock `'app.saved_meals:' || user_id` and `409` on duplicate name.
2. Implement `POST /v1/nutrition/saved-meals/from-slot` atomically copying snapshots + quantities from `(entry_date, meal_slot)` (`422` if `0` or `> 30` entries; `409` on duplicate name or `> 100` meals) without mutating the source slot.
3. Implement `POST /v1/nutrition/saved-meals/{meal_id}/apply` locking `saved_meals FOR SHARE` (`404` if missing), checking `existing_count + meal_item_count <= 100` under advisory lock `'app.nutrition_diary_entries:' || user_id || ':' || entry_date`, inserting independent diary rows, and returning `NutritionDiaryDayResponse`.
4. Add unit tests in `apps/api/tests/test_saved_meals.py` covering all three `SavedMealItemInput` cases, `from-slot` empty/`> 30` rejections, `apply` daily cap overflow (`409`), and independent-copy isolation.

## Verification and Test Plan

- **Commands to run:**
  - `uv run --directory apps/api ruff check`
  - `uv run --directory apps/api pytest -rs tests/test_saved_meals.py`
- **Expected verification outcomes:** Tests fail if `PUT` fails with `422` when a preserved item's `custom_food_id` was concurrently deleted, if `from-slot` accepts `0` or `31` items, if `apply` exceeds the `100`/day diary cap, or if duplicate meal names fail to map to `409`.

## Security and Data Impact

- **Data / Auth / Storage:** `ES256` JWT + `AuthenticatedDb` (`SET LOCAL ROLE authenticated` + `FORCE RLS`); transactional locks prevent race conditions on per-user caps and concurrent edits.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Failing to degrade `custom_food_id` to `None` when a preserved Saved Meal item references a deleted Custom Food would break `PUT` edits (`CUJ 4`).
- **Rollback strategy:** Delete `apps/api/src/api/routers/saved_meals.py` and `apps/api/tests/test_saved_meals.py`.

## Review

- [x] Independent review verdict: `PASS` (0 Must/Should fix; provenance re-check and ordered `created_at` on apply accepted as defensive additions).
