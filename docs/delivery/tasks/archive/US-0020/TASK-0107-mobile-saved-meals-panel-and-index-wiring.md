# TASK-0107: Mobile: Saved Meals Panel, Apply Modal & Nutrition Index Tab Wiring

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0107`
- **Tracking Issue:** `#161`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0102`, `TASK-0103`
- **Size estimate:** `2 files / ~220 lines`

## Technical Objective

Implement `SavedMealsPanel.tsx` (listing Saved Meals with derived macro totals, item count, primary `Apply` modal picking target date + meal slot to call `applySavedMeal`, and tap-to-open detail/editor) and wire both `SavedMealsPanel` and `CustomFoodsPanel` into `src/app/(app)/nutrition/index.tsx` (`AC-8`, `AC-9`, `AC-10`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 4.4 (`Saved Meals Panel` & `Custom Foods Panel`; lines 668–673)
  - `apps/mobile/src/app/(app)/nutrition/index.tsx` *(created in `TASK-0100` / updated in `TASK-0102`)*
  - `apps/mobile/src/features/nutrition/CustomFoodsPanel.tsx` *(created in `TASK-0103`)*
- **Files to create / modify:**
  - Create `apps/mobile/src/features/nutrition/SavedMealsPanel.tsx`
  - Modify `apps/mobile/src/app/(app)/nutrition/index.tsx`
  - Create `apps/mobile/src/features/nutrition/__tests__/saved-meals-panel.test.tsx` *(test)*
- **Files NOT to touch:** `apps/mobile/src/features/nutrition/DiaryPanel.tsx`, `apps/mobile/src/features/nutrition/CustomFoodsPanel.tsx`, `apps/api/**`.

## Execution Plan

1. Create `SavedMealsPanel.tsx` calling `listSavedMeals` on focus, displaying each Saved Meal's name, item count, and tabular `kcal` + `P/C/F` totals, with `+ New Saved Meal`, tap-to-open `saved-meals/[id]`, and `Apply` modal (defaulting date to active diary date + slot selector) calling `applySavedMeal` and navigating/refreshing the diary.
2. Update `src/app/(app)/nutrition/index.tsx` to render `DiaryPanel`, `SavedMealsPanel`, and `CustomFoodsPanel` cleanly across the `Diary | Meals | Foods` segments (plus supporting `Apply Meal` picker mode from a diary slot).
3. Add `saved-meals-panel.test.tsx` verifying list rendering, `Apply` modal date/slot submission, `409` daily cap error feedback, and segment switching.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:** Jest tests verify all three `Nutrition` segments (`Diary | Meals | Foods`) mount properly, `Apply` calls `applySavedMeal` with selected `(entry_date, meal_slot)`, and `409`/network errors display retryable banners without crashing.

## Security and Data Impact

- **Data / Auth / Storage:** Uses generated `@elumia/api-client` (`listSavedMeals`, `applySavedMeal`); applies Saved Meals as independent diary rows (`AC-9`).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Hardcoding `"today"` in the Apply modal instead of defaulting to the active diary date breaks applying meals while browsing past/future dates.
- **Rollback strategy:** Revert `nutrition/index.tsx`; delete `SavedMealsPanel.tsx` and `saved-meals-panel.test.tsx`.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings).
