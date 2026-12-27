# TASK-0220: Mobile: First Light SavedMealsView

- **ID:** `TASK-0220`
- **Tracking Issue:** `#331`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0206`
- **Size estimate:** `2 files / ~200 lines`
- **Planned PR:** 4/5, into `feat/frontend-overhaul`

## Technical Objective

Build the First Light `SavedMealsView` (`features/nutrition/SavedMealsView.tsx`) with apply-target banner, flat meal list, `EmptyState` with `Orrery`, `Skeleton`, `LoadError`, and shared `ApplySavedMealSheet`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-8, AC-10, AC-11, `apps/mobile/src/features/nutrition/SavedMealsPanel.tsx`, `apps/mobile/src/features/nutrition/ApplySavedMealSheet.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/SavedMealsView.tsx`, `apps/mobile/src/features/nutrition/__tests__/SavedMealsView.test.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files NOT to touch:** `apps/mobile/src/features/nutrition/SavedMealsPanel.tsx`, `apps/mobile/src/app/(app)/nutrition/index.tsx`, `apps/mobile/src/components/**`

## Execution Plan

1. Implement `SavedMealsView` using `Button`, `EmptyState`, `Skeleton`, `LoadError`, and shared `ApplySavedMealSheet`.
2. Preserve `useFocusEffect` reload, stale-request guard, `401` silence, apply-target banner (`applyDate`, `applySlot`, `onClearApplyTarget`), `onApplied`, and `saved-meals-*` / `saved-meal-*` `testID`s.
3. Add to `KitScreen.tsx` and write unit tests covering list, empty state, apply-target banner, and apply flow.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Unit tests pass with zero legacy imports.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none.
- **Rollback strategy:** revert the task commit.

## Review

Removed `testID`s: `saved-meal-card-{id}-code`, `saved-meal-card-{id}-telemetry`, `saved-meals-load-error-message` (now `saved-meals-load-error`).

Deviations to assess:

- Kit preview is a toggle inside the "Apply saved meal" section.
- Copy changed (button and heading texts, empty state, removed hint); the separate per-meal kcal figure is gone because the macro line shows kcal.
- New optional props `onUndone`, `loadMeals`, `onNavigate`, `applyRequests`.

- [x] Independent review verdict: `PASS`. `Nice to have`: in the kit preview the `onApplied` toast is replaced at once by the apply toast.
