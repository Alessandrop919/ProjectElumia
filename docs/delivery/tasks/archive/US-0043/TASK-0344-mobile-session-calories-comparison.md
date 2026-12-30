# TASK-0344: Mobile: calories and volume change in the overview

- **ID:** `TASK-0344`
- **Tracking Issue:** `#493`
- **Parent User Story:** `US-0043` (`#447`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0335`, `TASK-0338`, `TASK-0339`, `TASK-0343`
- **Size estimate:** `2 files / ~70 lines`
- **Planned PR:** 2/2

## Technical Objective

Show the calorie estimate and the change in volume in the overview (AC-5, AC-6).

Story: [US-0043](../../../../requirements/user-stories/US-0043-session-report.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/workouts/SessionOverview.tsx`; `apps/mobile/src/features/workouts/session-overview.ts`; `docs/designs/features/us-0042-body-data.md` (texts)
- **Files to create / modify:** `apps/mobile/src/features/workouts/SessionOverview.tsx`, `apps/mobile/src/features/workouts/session-overview.ts`; tests `apps/mobile/src/features/workouts/__tests__/SessionOverview.test.tsx`, `apps/mobile/src/features/workouts/__tests__/session-overview.test.ts`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Show `≈ 320 kcal` with the word `estimate`; screen readers hear it too.
2. When only the weight is missing, link to the body data screen.
3. Show the change in volume with sign and unit, in words for screen readers and without a judging color.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover a value, a missing weight, a missing duration, more, less, and equal volume, and no earlier session.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings)
