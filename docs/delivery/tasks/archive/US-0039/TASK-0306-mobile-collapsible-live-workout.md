# TASK-0306: Mobile: collapsible exercises in the live workout

- **ID:** `TASK-0306`
- **Tracking Issue:** `#455`
- **Parent User Story:** `US-0039` (`#443`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0304`
- **Size estimate:** `1 files / ~90 lines`
- **Planned PR:** 1/1

## Technical Objective

`LiveWorkoutView` expands the exercise of the current set and follows it, and expands every exercise with an error (AC-4 to AC-6).

Story: [US-0039](../../../../requirements/user-stories/US-0039-collapsible-exercise-editing.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/workouts/LiveWorkoutView.tsx`; `apps/mobile/src/features/workouts/live-workout.ts` (current set)
- **Files to create / modify:** `apps/mobile/src/features/workouts/LiveWorkoutView.tsx`; tests `apps/mobile/src/features/workouts/__tests__/LiveWorkoutView.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Keep the expanded exercises in the state of the view, not in the stored workout.
2. Expand the exercise of the current set when it changes; never collapse one the user opened.
3. Keep the rest timer reachable when its set is in a collapsed exercise.
4. Expand every exercise with a flagged set, after a failed `Finish` and after a set that cannot be completed.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover completing the last set of an exercise, a user-opened exercise, an error in a collapsed exercise, and a running rest timer across collapse.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

**Deviations to assess:** `__tests__/template-start.test.tsx` is outside the File Scope; block toggle presses were added because collapsed exercises do not render their sets. An exercise added during a live workout starts expanded.

- [x] Independent review verdict: `PASS` (both deviations accepted).
