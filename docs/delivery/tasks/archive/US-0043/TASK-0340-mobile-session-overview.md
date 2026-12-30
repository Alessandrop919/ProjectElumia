# TASK-0340: Mobile: session overview

- **ID:** `TASK-0340`
- **Tracking Issue:** `#489`
- **Parent User Story:** `US-0043` (`#447`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `2 files / ~230 lines`
- **Planned PR:** 2/2

## Technical Objective

Add the overview component and the helper that computes muscle groups, sets, and average RPE from the session (AC-1).

Story: [US-0043](../../../../requirements/user-stories/US-0043-session-report.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/workouts/SessionDetailView.tsx` (summary); `apps/mobile/src/features/workouts/units.ts`; `apps/mobile/src/features/workouts/exercise-options.ts` (muscle group names); `docs/designs/DESIGN_SYSTEM.md` Sections 1, 5
- **Files to create / modify:** `apps/mobile/src/features/workouts/SessionOverview.tsx` (new), `apps/mobile/src/features/workouts/session-overview.ts` (new); tests `apps/mobile/src/features/workouts/__tests__/SessionOverview.test.tsx` (new), `apps/mobile/src/features/workouts/__tests__/session-overview.test.ts` (new)
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Compute muscle groups with their sets, most sets first; exercises, sets, and the mean of the RPE values present.
2. Lay out one main number and quieter values. Leave out what has no value.
3. Give every value a text for screen readers. `TASK-0342` puts the component in the page.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover strength, cardio, both, an exercise done twice, no RPE, and no duration, in both unit systems.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings)
