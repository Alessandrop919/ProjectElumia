# TASK-0307: Mobile: collapsible exercises in the template editor

- **ID:** `TASK-0307`
- **Tracking Issue:** `#456`
- **Parent User Story:** `US-0039` (`#443`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0304`
- **Size estimate:** `2 files / ~170 lines`
- **Planned PR:** 1/1

## Technical Objective

Bring the same collapse, summary, start, and error rules to templates (AC-1 to AC-3, AC-5, AC-6).

Story: [US-0039](../../../../requirements/user-stories/US-0039-collapsible-exercise-editing.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/workouts/TemplateExerciseBlock.tsx`; `apps/mobile/src/features/workouts/TemplateEditorView.tsx`; `apps/mobile/src/features/workouts/template-form.ts` (types); `apps/mobile/src/features/workouts/WorkoutExerciseBlock.tsx` (header from `TASK-0304`)
- **Files to create / modify:** `apps/mobile/src/features/workouts/TemplateExerciseBlock.tsx`, `apps/mobile/src/features/workouts/TemplateEditorView.tsx`; tests `apps/mobile/src/features/workouts/__tests__/TemplateExerciseBlock.test.tsx`, `apps/mobile/src/features/workouts/__tests__/TemplateEditorView.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Add `expanded` and `onToggle` with the same header behavior as `WorkoutExerciseBlock`.
2. Show the targets in the summary, including repetition ranges. Templates have no weight.
3. Apply the start, added, and error rules in `TemplateEditorView`.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover the summary of fixed and ranged targets, the start state, and an error in a collapsed exercise.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

**Deviations to assess:** `__tests__/templates-flow.test.tsx` is outside the File Scope; two block toggle presses were added because collapsed exercises do not render their sets.

- [x] Independent review verdict: `PASS` (deviation accepted).
