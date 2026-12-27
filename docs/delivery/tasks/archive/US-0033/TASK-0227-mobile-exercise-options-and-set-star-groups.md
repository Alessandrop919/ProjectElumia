# TASK-0227: Mobile: Exercise option lists and set star adapter

- **ID:** `TASK-0227`
- **Tracking Issue:** `#344`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0226`
- **Size estimate:** `3 files / ~120 lines`
- **Planned PR:** 1/5, into `feat/frontend-overhaul`

## Technical Objective

Move the muscle group and equipment lists and label formatters into a module without colors, and add the pure adapter that turns a session or history summary into `SetStars` groups (every saved set lit).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-4, AC-12, `apps/mobile/src/features/workouts/ExercisePickerModal.tsx`, `apps/mobile/src/ui/celestial/SetStars.tsx`, `packages/api-client/src/generated/types.gen.ts` (workout response types)
- **Files to create / modify:** `apps/mobile/src/features/workouts/exercise-options.ts`, `apps/mobile/src/features/workouts/set-star-groups.ts`, `apps/mobile/src/features/workouts/ExercisePickerModal.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Create `exercise-options.ts` with the lists, sentence-case labels, and formatters; no color data.
2. Keep `ExercisePickerModal` output identical: it re-exports or maps from the new module and keeps its colors.
3. Create `set-star-groups.ts`: one group per exercise in workout order, sets `done: true`, `weight`/`reps` passed through (`null` when absent).
4. Test empty, exercise without sets, missing weight or reps, and order.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Unit tests cover the adapter and formatters; existing catalog and picker tests pass unchanged.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Changing labels read by the legacy picker or catalog would break their tests.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no findings).
