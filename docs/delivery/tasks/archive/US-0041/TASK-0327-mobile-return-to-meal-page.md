# TASK-0327: Mobile: return to the meal after adding food

- **ID:** `TASK-0327`
- **Tracking Issue:** `#476`
- **Parent User Story:** `US-0041` (`#445`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0325`, `TASK-0326`
- **Size estimate:** `5 files / ~120 lines`
- **Planned PR:** 1/1

## Technical Objective

Search, scanner, Saved Meals, and Back return to the page the user started from, with the same day and meal (AC-5, AC-7).

Story: [US-0041](../../../../requirements/user-stories/US-0041-meal-pages.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/app/(app)/nutrition/lookup.tsx`; `apps/mobile/src/app/(app)/nutrition/scanner.tsx`; `apps/mobile/src/app/(app)/nutrition/index.tsx` (`onApplied`); `apps/mobile/src/features/nutrition/open-nutrition-diary.ts`
- **Files to create / modify:** `apps/mobile/src/app/(app)/nutrition/lookup.tsx`, `apps/mobile/src/app/(app)/nutrition/scanner.tsx`, `apps/mobile/src/app/(app)/nutrition/index.tsx`, `apps/mobile/src/app/(app)/nutrition/meal.tsx`, `apps/mobile/src/features/nutrition/MealView.tsx`; tests `apps/mobile/src/features/nutrition/__tests__/food-lookup.test.tsx`, `apps/mobile/src/features/nutrition/__tests__/barcode-scanner.test.tsx`, `apps/mobile/src/features/nutrition/__tests__/saved-meals-panel.test.tsx`, `apps/mobile/src/features/nutrition/__tests__/MealView.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Follow each path from the diary, the meal page, `Home`, and the quick log sheet, and note where it ends today.
2. Return to the starting page after a save. When there is no history, open the page of the logged meal.
3. On a meal page opened with `from=home`, Back, also the Android one, returns to `Home`; today the diary sits under it. Otherwise it goes back to the diary.
4. Do not add a second copy of a page to the history.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover each starting point, Back to `Home` and to the diary, a direct link without history, and the reload of the page after the change.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 1 `BLOCKED` -> Round 2 `PASS`; resolved duplicate `index` pop on `dismissTo`, `hasNutritionStackHistory()` for `Tabs` direct links, and backward stack scan for multi-hop custom-food flows)
