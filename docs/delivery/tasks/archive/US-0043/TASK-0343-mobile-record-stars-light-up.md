# TASK-0343: Mobile: light up new records once

- **ID:** `TASK-0343`
- **Tracking Issue:** `#492`
- **Parent User Story:** `US-0043` (`#447`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0342`
- **Size estimate:** `3 files / ~80 lines`
- **Planned PR:** 2/2

## Technical Objective

Right after saving, the record stars of the overview and sections light up once (AC-4).

Story: [US-0043](../../../../requirements/user-stories/US-0043-session-report.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/DESIGN_SYSTEM.md` Section 6; `apps/mobile/src/ui/celestial/SetStars.tsx` (star lighting up); `apps/mobile/src/features/workouts/SessionDetailView.tsx` (`justSaved`)
- **Files to create / modify:** `apps/mobile/src/features/workouts/SessionOverview.tsx`, `apps/mobile/src/features/workouts/SessionExerciseCard.tsx`, `apps/mobile/src/features/workouts/SessionDetailView.tsx`; tests `apps/mobile/src/features/workouts/__tests__/SessionDetailView.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Pass `justSaved` down and animate the stars with the timing of `src/ui/motion.ts`.
2. Announce the number of new records once, politely, since the banner is gone.
3. Opening the session later shows the stars lit, with no motion.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover after saving, opened later, no records, and reduced motion.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings)
