# TASK-0274: Mobile: start the live workout from a template and the quick log

- **ID:** `TASK-0274`
- **Tracking Issue:** `#402`
- **Parent User Story:** `US-0007` (`#250`)
- **Status:** `In Review`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0273`
- **Size estimate:** `5 files / ~170 lines`
- **Planned PR:** 2/2, into `feat/frontend-overhaul`

## Technical Objective

Start from a template and from the quick log, return to the workout in progress, and remove the unused template mode of the form (AC-1, AC-7, AC-12).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/app/(app)/workouts/templates/[id]/start.tsx`; `apps/mobile/src/features/workouts/WorkoutLogger.tsx`; `apps/mobile/src/ui/shell/QuickLogSheet.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/workouts/templates/[id]/start.tsx`, `apps/mobile/src/ui/shell/QuickLogSheet.tsx`, `apps/mobile/src/features/workouts/WorkoutLogger.tsx`, `apps/mobile/src/features/workouts/WorkoutEditorView.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `template-start.test.tsx`, `QuickLogSheet.test.tsx`, `WorkoutEditorView.test.tsx`
- **Files NOT to touch:** `workouts/new` behavior, `apps/api/`, `supabase/`

## Execution Plan

1. Change the template route.
2. Change the quick log.
3. Remove the template mode of the form.
4. Adapt the tests.

## Constraints

- The template route starts the workout after the template has loaded, then replaces itself with `workouts/live`. If a workout is in progress it goes there without loading the template.
- The quick log button reads `Return to workout` while a workout is in progress.
- On a template start these go with their element and stay on `workouts/new`: `new-workout-screen`, `new-workout-back-button`, `workout-save-button`, `workout-discard-changes*`, `workout-metadata-accordion-*`, `workout-date-input`, `workout-time-input`, `workout-duration-input`.
- Adapt existing cases; delete one only with a written reason.

## Verification and Test Plan

- **Commands to run:** the lint, typecheck, and test commands of `apps/mobile/AGENTS.md`
- **Expected verification outcomes:** Tests pass; `workouts/new`, edit, and duplicate are unchanged.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Changes the workout start flow.
- **Rollback strategy:** Revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (one `Should fix` resolved: the deleted test is recorded below).

Deleted test case: `WorkoutEditorView.test.tsx` "starts from a template, warns about a missing weight, and records the origin". `WorkoutEditorView` no longer has a `template` prop; the title, the missing-weight warning, and `template_id` are tested on the live workout in `template-start.test.tsx`.
