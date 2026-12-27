# TASK-0244: Mobile: First Light SessionDetailView

- **ID:** `TASK-0244`
- **Tracking Issue:** `#361`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0227, TASK-0228`
- **Size estimate:** `2 files / ~280 lines`
- **Planned PR:** 4/5, into `feat/frontend-overhaul`

## Technical Objective

Build the read view of a session: summary, set stars, exercise blocks with every set, RPE, and records.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-4, AC-12, `apps/mobile/src/app/(app)/workouts/[id].tsx`, `apps/mobile/src/features/workouts/set-star-groups.ts`, `apps/mobile/src/features/workouts/ExerciseArtwork.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/SessionDetailView.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Build summary and set stars.
2. Build blocks with insights links and records as text with `★`.
3. Show it in the kit and add tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** New tests pass, including a session with no sets and cardio values.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** A value dropped by mistake.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS after round 2 (two Should fix resolved: exercise heading outside the insights link; repeated-exercise test).
