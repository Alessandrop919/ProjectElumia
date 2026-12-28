# TASK-0321: Mobile: food photos in search and in the log sheet

- **ID:** `TASK-0321`
- **Tracking Issue:** `#470`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0317`, `TASK-0319`
- **Size estimate:** `2 files / ~80 lines`
- **Planned PR:** 4/4

## Technical Objective

Show food photos and their source in the search results and in the log sheet (AC-5, AC-9).

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/nutrition/FoodLookupSections.tsx`; `apps/mobile/src/features/nutrition/LogFoodSheet.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/FoodLookupSections.tsx`, `apps/mobile/src/features/nutrition/LogFoodSheet.tsx`; tests `apps/mobile/src/features/nutrition/__tests__/FoodLookupSections.test.tsx`, `apps/mobile/src/features/nutrition/__tests__/LogFoodSheet.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Add `FoodThumb` to each result and to the header of the sheet.
2. Add the credit and licence near the source label.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover results with and without a photo and the credit. Names stay readable at `390px` and with large text.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 1; no blocking findings)
