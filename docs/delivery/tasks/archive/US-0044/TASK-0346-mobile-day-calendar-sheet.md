# TASK-0346: Mobile: calendar to choose a day

- **ID:** `TASK-0346`
- **Tracking Issue:** `#495`
- **Parent User Story:** `US-0044` (`#448`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~220 lines`
- **Planned PR:** 2/2

## Technical Objective

Add a bottom sheet with a month calendar that returns a past day or today (AC-1).

Story: [US-0044](../../../../requirements/user-stories/US-0044-home-past-day.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/ui/primitives/BottomSheet.tsx`; `apps/mobile/src/features/nutrition/formatting.ts` (`stepIsoDate`); `docs/designs/DESIGN_SYSTEM.md` Sections 5, 7, 10
- **Files to create / modify:** `apps/mobile/src/features/home/DayCalendarSheet.tsx` (new); tests `apps/mobile/src/features/home/__tests__/DayCalendarSheet.test.tsx` (new)
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Draw months from Monday, with previous and next month, using calendar dates only and no package.
2. Disable days after today and the next month when it has none before.
3. Mark today and the chosen day by shape as well as color. Support arrow keys on the web and full dates for screen readers.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover February in a leap year, a month that starts on Sunday, the change of year, today, and a future day that cannot be chosen.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS`
