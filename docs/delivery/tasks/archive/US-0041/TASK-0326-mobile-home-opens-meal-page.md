# TASK-0326: Mobile: open a meal from Home

- **ID:** `TASK-0326`
- **Tracking Issue:** `#475`
- **Parent User Story:** `US-0041` (`#445`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0325`
- **Size estimate:** `3 files / ~80 lines`
- **Planned PR:** 1/1

## Technical Objective

Pressing a meal on `Home` opens its page (AC-4).

Story: [US-0041](../../../../requirements/user-stories/US-0041-meal-pages.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/home/MealsSection.tsx`; `apps/mobile/src/app/(app)/home/index.tsx`
- **Files to create / modify:** `apps/mobile/src/features/home/MealsSection.tsx`, `apps/mobile/src/app/(app)/home/index.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `apps/mobile/src/features/home/__tests__/MealsSection.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Make the name and calories of each meal one pressable control, beside the `+`.
2. Open the page with the day of the loaded data and `from=home`, keeping the tab usable. Update the use in the design kit.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover both controls and the date and slot in the address.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (no blocking or non-blocking findings)
