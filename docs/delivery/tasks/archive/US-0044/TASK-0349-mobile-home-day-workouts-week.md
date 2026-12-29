# TASK-0349: Mobile: workouts and week of the chosen day

- **ID:** `TASK-0349`
- **Tracking Issue:** `#498`
- **Parent User Story:** `US-0044` (`#448`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0345`, `TASK-0348`
- **Size estimate:** `5 files / ~220 lines`
- **Planned PR:** 2/2

## Technical Objective

On a past day, show the workouts done that day and its week, and hide the trend (AC-4 to AC-6, AC-9).

Story: [US-0044](../../../../requirements/user-stories/US-0044-home-past-day.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/app/(app)/home/index.tsx`; `apps/mobile/src/features/home/WorkoutSection.tsx`; `apps/mobile/src/features/home/WeekSection.tsx`; `packages/api-client/src/generated/types.gen.ts` (`BriefingDayResponse`)
- **Files to create / modify:** `apps/mobile/src/app/(app)/home/index.tsx`, `apps/mobile/src/features/home/WorkoutSection.tsx`, `apps/mobile/src/features/home/WeekSection.tsx`, `apps/mobile/src/app/(app)/home/weekly-briefing.tsx`, `apps/mobile/src/features/observatory/WeeklyBriefingView.tsx`; tests `apps/mobile/src/features/home/__tests__/WorkoutSection.test.tsx`, `apps/mobile/src/features/home/__tests__/WeekSection.test.tsx`, `apps/mobile/src/features/observatory/__tests__/weekly-briefing.test.tsx`, `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Ask for the briefing and the summary of the week that contains the day.
2. Take the workouts of the day from the briefing; show each with a link, or say there were none.
3. Do not load templates and trend on a past day.
4. Open the weekly briefing on the shown week, through an optional `week_start` in its address; without it the screen opens as today. Make any new prop optional, so the design kit does not change.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover zero, one, and two workouts, a day in the current week, a day in another year, and the trend back on today.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS`
