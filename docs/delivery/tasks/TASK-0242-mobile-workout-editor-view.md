# TASK-0242: Mobile: First Light WorkoutEditorView

- **ID:** `TASK-0242`
- **Tracking Issue:** `#359`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0230, TASK-0241`
- **Size estimate:** `2 files / ~290 lines`
- **Planned PR:** 4/5, into `feat/frontend-overhaul`

## Technical Objective

Build the workout editor view: title, date, time, duration, notes, blocks, and footer.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../requirements/user-stories/US-0033-first-light-workouts.md) AC-5, `apps/mobile/src/features/workouts/WorkoutEditor.tsx`, `apps/mobile/src/features/workouts/WorkoutExerciseBlock.tsx`, `apps/mobile/src/features/workouts/ExercisePickerSheet.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/WorkoutEditorView.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Compose fields, blocks, and footer with the wide layout.
2. Wire the picker sheet and removal confirmation (`Dialog`, not `ConfirmModal`).
3. Show it in the kit and add tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** New tests pass.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Keyboard handling inside long forms.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: pending.
