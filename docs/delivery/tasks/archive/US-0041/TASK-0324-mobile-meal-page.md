# TASK-0324: Mobile: meal page

- **ID:** `TASK-0324`
- **Tracking Issue:** `#473`
- **Parent User Story:** `US-0041` (`#445`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0303`, `TASK-0323`
- **Size estimate:** `3 files / ~290 lines`
- **Planned PR:** 1/1

## Technical Objective

Add the page of one meal at `/nutrition/meal?date=<date>&slot=<slot>` with totals, foods, and actions (AC-2, AC-3, AC-6).

Story: [US-0041](../../../../requirements/user-stories/US-0041-meal-pages.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/nutrition/DiaryView.tsx` (loading, slots, edit sheet); `apps/mobile/src/features/nutrition/formatting.ts` (`isValidIsoDate`, `isMealSlot`); `apps/mobile/src/ui/shell/Dock.tsx` (`dockHidden`); `docs/designs/DESIGN_SYSTEM.md` Sections 5, 7
- **Files to create / modify:** `apps/mobile/src/features/nutrition/MealView.tsx` (new), `apps/mobile/src/app/(app)/nutrition/meal.tsx` (new), `apps/mobile/README.md`; tests `apps/mobile/src/features/nutrition/__tests__/MealView.test.tsx` (new)
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Read the day with the existing diary request and show the chosen slot, with its own loading and error states. `MealView` takes an `onBack` prop from the route.
2. Reuse `MealEntryRow` and `EditDiaryEntrySheet`, including undo after a deletion.
3. Add the actions: add food, `Apply meal`, and, when the meal has foods, `Save as meal` with its icon from `TASK-0303`. `Apply meal` opens `/(app)/nutrition` with `view=meals`, `apply_date`, and `apply_slot`: `setParams`, used by the diary, does not work from this route.
4. Fall back to the diary for an invalid date or slot. The dock is hidden, as on the other Nutrition sub-pages.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover a full and an empty meal, the address opened by each action, edit, delete and undo, a load error, and invalid parameters.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 1 `BLOCKED` -> Round 2 `PASS`; resolved `onRestored={notifyDiaryChanged}` so Undo notifies `useDiaryChanges` subscribers even after `MealView` unmounts)
