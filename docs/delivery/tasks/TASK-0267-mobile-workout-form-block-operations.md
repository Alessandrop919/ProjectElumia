# TASK-0267: Mobile: move block operations and the notes field out of the editor view

- **ID:** `TASK-0267`
- **Tracking Issue:** `#395`
- **Parent User Story:** `US-0007` (`#250`)
- **Status:** `In Review`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0266`
- **Size estimate:** `3 files / ~230 lines`
- **Planned PR:** 1/2, into `feat/frontend-overhaul`

## Technical Objective

Move the block operations (add exercise, move, add and remove set, change value) into `workout-form.ts` and the notes field into `WorkoutNotesField.tsx`, with no behavior change (AC-12).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/workouts/WorkoutEditorView.tsx`; `apps/mobile/src/features/workouts/workout-form.ts`; `apps/mobile/src/features/workouts/__tests__/workout-form.test.ts`
- **Files to create / modify:** `apps/mobile/src/features/workouts/workout-form.ts`, `apps/mobile/src/features/workouts/WorkoutNotesField.tsx`, `apps/mobile/src/features/workouts/WorkoutEditorView.tsx`; tests `workout-form.test.ts`
- **Files NOT to touch:** the cases of `WorkoutEditorView.test.tsx`, `apps/api/`, `supabase/`

## Execution Plan

1. Add the block operations to `workout-form.ts` as pure functions.
2. Extract `WorkoutNotesField`.
3. Use both in the editor view.
4. Test the block operations.

## Verification and Test Plan

- **Commands to run:** the lint, typecheck, and test commands of `apps/mobile/AGENTS.md`
- **Expected verification outcomes:** Tests pass; the `WorkoutEditorView` tests pass with no changed case; nothing changes for the user.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** No visible effect until PR 2 wires it in.
- **Rollback strategy:** Revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 1; no findings).
