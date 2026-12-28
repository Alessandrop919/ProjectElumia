# TASK-0322: Mobile: use my foods in Saved Meals

- **ID:** `TASK-0322`
- **Tracking Issue:** `#471`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0315`, `TASK-0319`, `TASK-0320`
- **Size estimate:** `2 files / ~100 lines`
- **Planned PR:** 4/4

## Technical Objective

The food picker of Saved Meals offers the user's whole food list, with photos (AC-7, AC-9).

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/nutrition/SavedMealFoodPickerSheet.tsx`; `apps/mobile/src/features/nutrition/SavedMealEditorView.tsx` (added item)
- **Files to create / modify:** `apps/mobile/src/features/nutrition/SavedMealFoodPickerSheet.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `apps/mobile/src/features/nutrition/__tests__/SavedMealFoodPickerSheet.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Replace the custom foods request with the new list, also in the sample data of the design kit.
2. Map a library food to an Open Food Facts item and a custom food to a custom item.
3. Show `FoodThumb` in each row.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover adding a food of each kind and the values that are saved.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 2; one Should fix resolved: search results already in the picker list are no longer listed twice)
- Deviations to assess: two tests outside File Scope got mock updates (`SavedMealEditorView.test.tsx`, `saved-meal-editor.test.tsx`); no mapping function was added for plan step 2; `CandidateRow` already draws the thumbnail of plan step 3; a food listed in the picker list can also appear in its search results (no filter by `off_code`); the list shows its first 100 foods.
