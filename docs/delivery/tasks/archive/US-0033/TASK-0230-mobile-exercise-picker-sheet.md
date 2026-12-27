# TASK-0230: Mobile: First Light ExercisePickerSheet

- **ID:** `TASK-0230`
- **Tracking Issue:** `#347`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0228, TASK-0229`
- **Size estimate:** `2 files / ~270 lines`
- **Planned PR:** 1/5, into `feat/frontend-overhaul`

## Technical Objective

Build `ExercisePickerSheet`, a bottom sheet with search, muscle group sections, custom section, and `Create and add` through `CustomExerciseSheet`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-8, AC-11, `apps/mobile/src/features/workouts/ExercisePickerModal.tsx`, `apps/mobile/src/features/workouts/ExerciseArtwork.tsx`, `apps/mobile/src/features/workouts/CustomExerciseSheet.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/ExercisePickerSheet.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Build the list with the current search fields and section order.
2. Use `Skeleton`, `LoadError` (retry keeps data), and `EmptyState` with `Orrery`.
3. Wire `Create and add`, prefilled with the search text from the empty state.
4. Show it in the kit and test search, sections, selection, create, load error, and `401`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** New tests pass; no screen changes.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** A second modal stacked on a sheet can misbehave on iOS or web: verify the create flow.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no findings).
