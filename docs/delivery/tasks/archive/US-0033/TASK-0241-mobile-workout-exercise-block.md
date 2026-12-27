# TASK-0241: Mobile: First Light WorkoutExerciseBlock

- **ID:** `TASK-0241`
- **Tracking Issue:** `#358`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0228, TASK-0240`
- **Size estimate:** `2 files / ~290 lines`
- **Planned PR:** 4/5, into `feat/frontend-overhaul`

## Technical Objective

Build the workout exercise block: set rows, optional RPE, repetition hints, suggested weight, missing-weight warning, and reorder.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-5, AC-12, `apps/mobile/src/features/workouts/WorkoutEditor.tsx`, `apps/mobile/src/features/workouts/ExerciseBlockCard.tsx`, `apps/mobile/src/features/workouts/NumericCell.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/WorkoutExerciseBlock.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Build rows and RPE toggle from the form model.
2. Keep hints, suggestions, warnings, and field errors.
3. Show it in the kit and add tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** New tests pass.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Text size at 200% on the set grid.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (2 Nice to have, not applied).
