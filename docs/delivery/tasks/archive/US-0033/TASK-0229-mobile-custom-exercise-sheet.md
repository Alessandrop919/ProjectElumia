# TASK-0229: Mobile: First Light CustomExerciseSheet

- **ID:** `TASK-0229`
- **Tracking Issue:** `#346`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0227`
- **Size estimate:** `2 files / ~220 lines`
- **Planned PR:** 1/5, into `feat/frontend-overhaul`

## Technical Objective

Build `CustomExerciseSheet`: create or edit a custom exercise with name, modality, and wrapping `ChipGroup`s for muscle group and equipment (decision 3), showing server field errors and the `409` rule.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-8, `apps/mobile/src/features/workouts/ExercisePickerModal.tsx`, `apps/mobile/src/app/(app)/workouts/exercises.tsx`, `apps/mobile/src/ui/primitives/BottomSheet.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/CustomExerciseSheet.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Build the sheet on `BottomSheet`, `TextField`, `SegmentedControl`, and `ChipGroup`.
2. Keep the current validation (required, 80 characters), the cardio defaults, the single-request lock, `401` silence, and field and `409` errors.
3. Show it in the kit.
4. Test create, edit, 80 and 81 characters, empty name, server error, `409`, and double submit.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** New tests pass at the exact limits; no screen changes.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Behavior must match both the catalog form and the picker form that it replaces.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 1, two missing tests added).
