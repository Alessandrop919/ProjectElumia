# TASK-0273: Mobile: live workout route, save, retry, and discard

- **ID:** `TASK-0273`
- **Tracking Issue:** `#401`
- **Parent User Story:** `US-0007` (`#250`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0269, TASK-0272`
- **Size estimate:** `4 files / ~230 lines`
- **Planned PR:** 2/2, into `feat/frontend-overhaul`

## Technical Objective

Add the route `workouts/live`: load the workout when the app opens, save, retry, discard; dock hidden; dismissible by `openHistory` (AC-8 to AC-11).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0007](../../../../requirements/user-stories/US-0007-live-workout-session.md) AC-8 to AC-11; `apps/mobile/src/features/workouts/live-workout-store.ts`; `apps/mobile/src/features/workouts/open-history.ts`
- **Files to create / modify:** `apps/mobile/src/app/(app)/workouts/live.tsx`, `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/ui/shell/Dock.tsx`, `apps/mobile/src/features/workouts/open-history.ts`; tests for the route, `Dock.test.tsx`, `history-navigation.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`

## Execution Plan

1. Add the route and load on app open.
2. Add save and retry.
3. Add discard.
4. Hide the dock and update `openHistory`.
5. Test the required cases.

## Constraints

- `workouts/live` with no workout goes to `Workouts`. After a save, the screen first moves to `/(app)/workouts/<id>?saved=1` and then clears the workout.
- Back never discards.
- A `4xx` reply means that nothing was saved. No reply, or a `5xx`, is uncertain: the workout remembers it, and the retry finds a session with the same start time with `listWorkouts`, then calls `updateWorkout` or `createWorkout`. If the search fails, nothing is sent.
- The time stops at the first `Finish`, and counts again if a set changes (Approved Decision 4).
- Required cases: retry after a lost reply does not create a second session; double press on `Finish`; `401` during `Finish` keeps the workout.

## Verification and Test Plan

- **Commands to run:** the lint, typecheck, and test commands of `apps/mobile/AGENTS.md`
- **Expected verification outcomes:** The required cases pass.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Changes the workout start flow.
- **Rollback strategy:** Revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; one `Should fix` resolved).
