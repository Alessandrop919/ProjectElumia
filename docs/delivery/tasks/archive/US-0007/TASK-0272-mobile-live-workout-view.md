# TASK-0272: Mobile: live workout view

- **ID:** `TASK-0272`
- **Tracking Issue:** `#400`
- **Parent User Story:** `US-0007` (`#250`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0267, TASK-0270, TASK-0271`
- **Size estimate:** `2 files / ~290 lines`
- **Planned PR:** 2/2, into `feat/frontend-overhaul`

## Technical Objective

Add the live workout view: title, elapsed time, set stars, blocks, rest, notes, `Finish`, `Discard` (AC-1 to AC-4, AC-8, AC-10, AC-14).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0007](../../../../requirements/user-stories/US-0007-live-workout-session.md) Layout and Acceptance Criteria; `apps/mobile/src/features/workouts/live-workout.ts`; `apps/mobile/src/features/workouts/WorkoutExerciseBlock.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/LiveWorkoutView.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `__tests__/LiveWorkoutView.test.tsx`
- **Files NOT to touch:** routes, `apps/api/`, `supabase/`

## Execution Plan

1. Lay out header, stars, and title.
2. Add the blocks with check-off and rest.
3. Add notes, `Finish`, and `Discard`.
4. Show it in `/kit`.
5. Test it.

## Constraints

- The rest timer appears under the set just completed: `Screen` has one scroll and no fixed footer on phones.
- Only the parts that show a time use the clock hook.
- `Discard workout` asks for confirmation.
- Keep `workout-title-input`, `workout-notes-input`, `workout-add-exercise-button`, and every `block-*` value; new values are `live-workout-*`.

## Verification and Test Plan

- **Commands to run:** the lint, typecheck, and test commands of `apps/mobile/AGENTS.md`
- **Expected verification outcomes:** Tests pass.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Changes the workout start flow.
- **Rollback strategy:** Revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings; deviations accepted).

Deviations to assess:

- Toggling RPE after a failed save does not restart the elapsed time (`updateLiveBlocks` counts only changed set rows).
- The `/kit` preview is a toggle inside the Rest timer section; no test opens it.
- The view is 451 lines against a size estimate of about 290.
