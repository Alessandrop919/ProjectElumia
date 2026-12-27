# TASK-0240: Mobile: Move the workout form model out of WorkoutEditor

- **ID:** `TASK-0240`
- **Tracking Issue:** `#357`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0226`
- **Size estimate:** `2 files / ~300 lines`
- **Planned PR:** 3/5, into `feat/frontend-overhaul`

## Technical Objective

Move workout draft types, hydration, validation, and payload into `workout-form.ts` with no behavior change.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-5, `apps/mobile/src/features/workouts/WorkoutEditor.tsx`, `apps/mobile/src/features/workouts/units.ts`
- **Files to create / modify:** `apps/mobile/src/features/workouts/workout-form.ts`, `apps/mobile/src/features/workouts/WorkoutEditor.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Move pure types and functions.
2. Import them back into `WorkoutEditor`.
3. Add boundary tests for every validation limit and unit conversion in the payload.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Existing workout tests pass unchanged; new boundary tests pass.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Silent payload or validation drift.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (round 1), no findings.
