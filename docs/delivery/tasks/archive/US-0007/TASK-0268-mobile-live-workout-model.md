# TASK-0268: Mobile: live workout model

- **ID:** `TASK-0268`
- **Tracking Issue:** `#396`
- **Parent User Story:** `US-0007` (`#250`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0267`
- **Size estimate:** `1 file / ~280 lines`
- **Planned PR:** 1/2, into `feat/frontend-overhaul`

## Technical Objective

Add the live workout model as pure functions: start, complete, undo, current set, rest, elapsed time, request to save, write and read as text (AC-1 to AC-5, AC-8, AC-11, AC-13).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0007](../../../../requirements/user-stories/US-0007-live-workout-session.md) Acceptance Criteria; `apps/mobile/src/features/workouts/workout-form.ts`
- **Files to create / modify:** `apps/mobile/src/features/workouts/live-workout.ts`; tests `__tests__/live-workout.test.ts`
- **Files NOT to touch:** screens, `apps/api/`, `supabase/`

## Execution Plan

1. Define the state and the start.
2. Add complete, undo, current set, and rest.
3. Add elapsed time and the request to save.
4. Add write and read as text.
5. Test limits and the values just outside them.

## Constraints

- Times are stored as instants (`startedAt`, `restEndsAt`, `finishedAt`), never as counters. Elapsed time and rest are computed from the clock, never below zero.
- Reuse `EditableExerciseBlock`, the hydration, and `validateWorkout`: one set is checked by passing only that set. No second set of limits.
- After a set is completed, the next open set after it becomes current; if there is none, the first open one. A reopened set becomes current.
- Completing a set during a rest starts a new `90` second rest. `+15 s` also extends the total shown by the ring when the remaining rest exceeds it. Undoing any set, or removing the set that started the rest, stops it. No rest runs without an open set.
- Values of a completed set can still be edited. If they become invalid, `Finish` is blocked and the set shows its error.
- The request leaves out exercises with no completed set, and renumbers `entry_order` and `set_number`.
- Saved text has a version number, the user ID, and the unit. Text that is corrupt, of another version, or of another user is deleted.
- Restored rows get new IDs, because `nextLocalId()` restarts from 1 after a restart. The workout keeps the unit it started with.

## Verification and Test Plan

- **Commands to run:** the lint, typecheck, and test commands of `apps/mobile/AGENTS.md`
- **Expected verification outcomes:** Tests use a set clock and cover restore after midnight and a unit change during a workout.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** No visible effect until PR 2 wires it in.
- **Rollback strategy:** Revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 1; no blocking findings. 323 source lines against about 280. Nice to have left: `validateWorkout` does not enforce 100 sets for each exercise).
