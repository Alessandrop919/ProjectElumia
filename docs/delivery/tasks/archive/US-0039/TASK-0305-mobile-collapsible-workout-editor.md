# TASK-0305: Mobile: collapsible exercises in the workout editor

- **ID:** `TASK-0305`
- **Tracking Issue:** `#454`
- **Parent User Story:** `US-0039` (`#443`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0304`
- **Size estimate:** `1 files / ~80 lines`
- **Planned PR:** 1/1

## Technical Objective

`WorkoutEditorView` keeps which exercises are expanded and applies the start and error rules (AC-3, AC-5, AC-6).

Story: [US-0039](../../../../requirements/user-stories/US-0039-collapsible-exercise-editing.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/workouts/WorkoutEditorView.tsx`; `apps/mobile/src/features/workouts/WorkoutExerciseBlock.tsx` (props)
- **Files to create / modify:** `apps/mobile/src/features/workouts/WorkoutEditorView.tsx`; tests `apps/mobile/src/features/workouts/__tests__/WorkoutEditorView.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Keep the expanded `localId` values in state: the first one at the start, plus each added exercise.
2. Expand every exercise that has an entry in `setErrors` after a failed save.
3. Drop the id of a removed exercise; keep the state when the order changes.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover the start state for a new and an existing workout, an added exercise, an error in a collapsed exercise, and the order change.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

**Deviations to assess:** `__tests__/workouts-flow.test.tsx` is outside the File Scope; two presses of the block toggle were added because AC-3 collapses all but the first exercise.

- [x] Independent review verdict: `PASS` (deviation accepted; suggested test tightening applied).
