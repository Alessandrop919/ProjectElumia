# TASK-0348: Mobile: calories and meals of the chosen day

- **ID:** `TASK-0348`
- **Tracking Issue:** `#497`
- **Parent User Story:** `US-0044` (`#448`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0347`
- **Size estimate:** `3 files / ~120 lines`
- **Planned PR:** 2/2

## Technical Objective

The day and meals sections show the chosen day and log food on it (AC-3, AC-7, AC-9).

Story: [US-0044](../../../../requirements/user-stories/US-0044-home-past-day.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/app/(app)/home/index.tsx`; `apps/mobile/src/lib/useFocusLoad.ts`; `apps/mobile/src/features/home/DaySection.tsx`; `apps/mobile/src/features/home/MealsSection.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/home/index.tsx`, `apps/mobile/src/features/home/DaySection.tsx`, `apps/mobile/src/features/home/MealsSection.tsx`; tests `apps/mobile/src/features/home/__tests__/DaySection.test.tsx`, `apps/mobile/src/features/home/__tests__/MealsSection.test.tsx`, `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Ask for the diary of the chosen day. Show the loading state on a change, never the old day under the new date.
2. Use the date of the loaded data, not `today_date`, for the `+`, the meal pages, and `Open diary`, which already accepts a date but gets none today.
3. Correct the texts that say today on a past day.
4. Make any new prop optional, so the design kit does not change.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover the date in each request and address, a slow answer that arrives after another choice, and the dock action that still uses today.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS`
