# TASK-0270: Mobile: optional set check-off in the exercise block

- **ID:** `TASK-0270`
- **Tracking Issue:** `#398`
- **Parent User Story:** `US-0007` (`#250`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0266`
- **Size estimate:** `2 files / ~170 lines`
- **Planned PR:** 1/2, into `feat/frontend-overhaul`

## Technical Objective

Add an optional check-off to the exercise block: a button in place of the set number, the completed and current look, and a slot under a set for the rest timer (AC-2 to AC-4, AC-14). Without the new props the block is unchanged.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/workouts/WorkoutExerciseBlock.tsx`; `docs/designs/DESIGN_SYSTEM.md` Sections 7 and 8.3; [US-0007](../../../../requirements/user-stories/US-0007-live-workout-session.md) AC-14
- **Files to create / modify:** `apps/mobile/src/features/workouts/WorkoutExerciseBlock.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `WorkoutExerciseBlock.test.tsx`
- **Files NOT to touch:** the editor view behavior, `apps/api/`, `supabase/`

## Execution Plan

1. Add the optional check-off props.
2. Draw the button, completed and current states.
3. Add the slot under a set.
4. Show it in `/kit`.
5. Test it.

## Constraints

- The button that completes a set shows the set number while open and a star when completed. The current set has an `effort` outline.
- Targets at least `44 x 44`; completed, current, and open sets are not told apart by color alone; the check-off is a checkbox named by set and exercise.
- New `testID`: `block-<i>-set-<j>-check`. Existing `block-*` values are kept.
- Approved Decision 2: keep the current rows, no new set card or stepper.

## Verification and Test Plan

- **Commands to run:** the lint, typecheck, and test commands of `apps/mobile/AGENTS.md`
- **Expected verification outcomes:** Tests pass; `/kit` shows the check-off at `390px` and desktop in `umbra` and `aphelion`.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** No visible effect until PR 2 wires it in.
- **Rollback strategy:** Revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 1; no blocking findings, one Nice to have resolved: Space while disabled is now tested).
