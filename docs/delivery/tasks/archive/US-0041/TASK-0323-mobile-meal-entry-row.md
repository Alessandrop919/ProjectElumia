# TASK-0323: Mobile: reusable meal entry row with photo

- **ID:** `TASK-0323`
- **Tracking Issue:** `#472`
- **Parent User Story:** `US-0041` (`#445`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0318`, `TASK-0319`
- **Size estimate:** `2 files / ~130 lines`
- **Planned PR:** 1/1

## Technical Objective

Move the entry row out of `DiaryView` into its own component and add the food photo, so the meal page can use it (AC-2).

Story: [US-0041](../../../../requirements/user-stories/US-0041-meal-pages.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/nutrition/DiaryView.tsx` (`EntryRow`); `apps/mobile/src/features/nutrition/FoodThumb.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/MealEntryRow.tsx` (new), `apps/mobile/src/features/nutrition/DiaryView.tsx`; tests `apps/mobile/src/features/nutrition/__tests__/MealEntryRow.test.tsx` (new), `apps/mobile/src/features/nutrition/__tests__/DiaryView.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Move `EntryRow` and its styles without changing `testID` values or the accessible name.
2. Add `FoodThumb` before the name.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** The diary tests pass without changes to their expectations, except the photo.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (no blocking or non-blocking findings)
