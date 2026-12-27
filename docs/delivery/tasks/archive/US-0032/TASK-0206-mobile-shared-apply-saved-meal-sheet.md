# TASK-0206: Mobile: Shared First Light ApplySavedMealSheet

- **ID:** `TASK-0206`
- **Tracking Issue:** `#317`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0204`
- **Size estimate:** `2 files / ~220 lines`
- **Planned PR:** 1/5, into `feat/frontend-overhaul`

## Technical Objective

Build the shared First Light `ApplySavedMealSheet` (`BottomSheet`) used by both `SavedMealsView` and `SavedMealDetailScreen`, with target date input, prev/next day steppers, meal slot `ChipGroup`, and `Toast` with `Undo` on success.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-8, AC-9, `apps/mobile/src/features/nutrition/SavedMealsPanel.tsx` (`ApplySavedMealSheet`), `apps/mobile/src/ui/primitives/Toast.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/ApplySavedMealSheet.tsx`, `apps/mobile/src/features/nutrition/__tests__/ApplySavedMealSheet.test.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files NOT to touch:** `apps/mobile/src/features/nutrition/SavedMealsPanel.tsx`, `apps/mobile/src/app/(app)/nutrition/saved-meals/[id].tsx`, `apps/mobile/src/components/**`

## Execution Plan

1. Implement `ApplySavedMealSheet` with `BottomSheet`, meal name/totals/item count, ISO `YYYY-MM-DD` `TextField` + prev/next day buttons (`stepIsoDate`), `ChipGroup` for meal slot, `LoadError`, `Cancel`, and `Apply to diary`.
2. On `applySavedMeal` success, show a `Toast` with `Undo` (deleting the created entry IDs via `deleteNutritionDiaryEntry`) and invoke `onApplied(trimmedDate)`.
3. Preserve concurrency lock, `401` silent return, `entry_date` validation & server field error mapping, and `apply-meal-*` `testID`s. Add to kit and write unit tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Unit tests verify date stepping, invalid ISO date rejection, apply submit, and `Undo` deleting created entry IDs.

## Security and Data Impact

- **Data / Auth / Storage:** none (reuses existing `applySavedMeal` and `deleteNutritionDiaryEntry`).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** partial failure if `Undo` deletes multiple entries; handle cleanly without unhandled rejections.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (isolated `Independent Reviewer` found 0 Must/Should/Nice-to-have items).
