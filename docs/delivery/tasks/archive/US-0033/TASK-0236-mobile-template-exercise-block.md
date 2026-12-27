# TASK-0236: Mobile: First Light TemplateExerciseBlock

- **ID:** `TASK-0236`
- **Tracking Issue:** `#353`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0228, TASK-0235`
- **Size estimate:** `2 files / ~260 lines`
- **Planned PR:** 3/5, into `feat/frontend-overhaul`

## Technical Objective

Build the template exercise block: target rows, add, remove, reorder, and errors.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-7, AC-12, `apps/mobile/src/features/workouts/TemplateEditor.tsx`, `apps/mobile/src/features/workouts/template-form.ts`, `apps/mobile/src/features/workouts/ExerciseArtwork.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/TemplateExerciseBlock.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Build the block and rows from the form model.
2. Name icon buttons by action and object, with 44 x 44 targets.
3. Show it in the kit.
4. Test add, remove, reorder at the ends, and errors.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** New tests pass.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Text size at 200% on narrow screens.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (round 2). Round 1: distance unit missing from the accessible name (Must fix, resolved), plus four Nice to have items, all applied.

Deviations to assess:

- Sentence-case texts and column headers replace the legacy uppercase ones; `Remove Exercise` is a named icon button; per-input unit tags removed.
- The add button is named `Add set to <exercise>`.
- Move up rotates the `down` icon by 180 degrees (`Icon` has no `up` path).
- A local `SetInput` is used instead of `TextField`.
- Above font scale 1.3 the column headers hide and inputs stack with captions.
