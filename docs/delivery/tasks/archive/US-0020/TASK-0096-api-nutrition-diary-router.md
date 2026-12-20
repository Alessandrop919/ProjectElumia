# TASK-0096: API: Nutrition Diary Router (Targets, Daily Summary & 4-Slot Diary CRUD)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0096`
- **Tracking Issue:** `#150`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0091`, `TASK-0094`
- **Size estimate:** `1 file / ~280 lines`

## Technical Objective

Implement `apps/api/src/api/routers/nutrition_diary.py` covering daily nutrition targets (`getNutritionTargets`, `upsertNutritionTargets`), timezone-aware `Home` daily summary (`getNutritionDailySummary`), and 4-slot daily diary CRUD (`getNutritionDiaryDay`, `createNutritionDiaryEntry`, `updateNutritionDiaryEntry`, `deleteNutritionDiaryEntry`) with `100`-entry/day advisory lock cap and inline `100g` snapshot persistence (`AC-1`, `AC-2`, `AC-3`, `AC-5`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 2.3 (`nutrition_diary.py` rows) & 2.4 (lines 517–525, 547–583)
  - [apps/api/src/api/routers/workouts.py](../../../../../apps/api/src/api/routers/workouts.py) *(timezone resolution and `AuthenticatedDb` patterns)*
- **Files to create / modify:**
  - Create `apps/api/src/api/routers/nutrition_diary.py`
  - Create `apps/api/tests/test_nutrition_diary.py` *(test)*
- **Files NOT to touch:** `apps/api/src/api/main.py` (wired in `TASK-0098`), `apps/api/src/api/routers/nutrition_foods.py`, `apps/api/src/api/routers/saved_meals.py`, `supabase/**`.

## Execution Plan

1. Implement `GET /v1/nutrition/targets` (returning `200` with `{ configured: false, targets: null }` when absent, never `404`) and `PUT /v1/nutrition/targets` (`INSERT ... ON CONFLICT (user_id) DO UPDATE`).
2. Implement timezone-aware `"today"` resolution helper reading `app.profiles.timezone` (falling back safely to `"UTC"` if missing/invalid), powering `GET /v1/nutrition/summary` and `GET /v1/nutrition/diary` (always returning all 4 slots in canonical order `breakfast`, `lunch`, `dinner`, `snacks` with `Decimal` rollups).
3. Implement `POST /v1/nutrition/diary/entries` (advisory lock `'app.nutrition_diary_entries:' || user_id || ':' || entry_date` capping at `100`; custom food `FOR KEY SHARE` snapshot or validated OFF snapshot), `PUT /v1/nutrition/diary/entries/{entry_id}`, and `DELETE /v1/nutrition/diary/entries/{entry_id}`.
4. Add unit tests in `apps/api/tests/test_nutrition_diary.py` covering unconfigured targets, invalid timezone fallback to `"UTC"`, 4-slot canonical ordering, `100`/day cap (`409`), custom-food `422` when missing, and `404` on unknown entry IDs.

## Verification and Test Plan

- **Commands to run:**
  - `uv run --directory apps/api ruff check`
  - `uv run --directory apps/api pytest -rs tests/test_nutrition_diary.py`
- **Expected verification outcomes:** Tests fail if unconfigured targets return `404`, if invalid `profiles.timezone` crashes instead of falling back to `"UTC"`, if diary slots omit empty buckets, or if `100`/day cap or custom-food snapshot lookup breaks.

## Security and Data Impact

- **Data / Auth / Storage:** `ES256` JWT + `AuthenticatedDb` (`SET LOCAL ROLE authenticated` + `FORCE RLS`); zero reads/writes on Samsung Health tables (`AC-11`).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Using `date.today()` in server local time instead of `profiles.timezone` would misalign `"today"` across timezones.
- **Rollback strategy:** Delete `apps/api/src/api/routers/nutrition_diary.py` and `apps/api/tests/test_nutrition_diary.py`.

## Review

- [x] Independent review verdict: `PASS` (0 Must/Should fix; Nice to have: shared timezone helper, real-DB cap test).
