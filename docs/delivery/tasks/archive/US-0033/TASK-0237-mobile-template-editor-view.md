# TASK-0237: Mobile: First Light TemplateEditorView

- **ID:** `TASK-0237`
- **Tracking Issue:** `#354`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0230, TASK-0236`
- **Size estimate:** `2 files / ~240 lines`
- **Planned PR:** 3/5, into `feat/frontend-overhaul`

## Technical Objective

Build the template editor view: name, blocks, picker sheet, and remove confirmation.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-7, AC-11, `apps/mobile/src/features/workouts/TemplateEditor.tsx`, `apps/mobile/src/features/workouts/TemplateExerciseBlock.tsx`, `apps/mobile/src/features/workouts/ExercisePickerSheet.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/TemplateEditorView.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Compose name, blocks, and footer with the `1.35 : 1` wide layout.
2. Wire the picker sheet and remove confirmation `Dialog`.
3. Show it in the kit and add tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** New tests pass.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** None beyond layout.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (round 2). Round 1: missing test for block reorder (Should fix, resolved); iOS announcement of the error banner added.

Deviations to assess:

- The footer is not sticky (`Screen` has no footer slot): actions follow the last block on phone and sit in the side column from 960px.
- The error banner sits above the actions instead of at the top; no retry button on save errors.
- Sentence-case texts; empty state has the title `No exercises yet`; kickers and block codes removed; `+ Exercise` is named `Add exercise`.
