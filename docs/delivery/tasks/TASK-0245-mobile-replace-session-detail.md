# TASK-0245: Mobile: Replace session detail

- **ID:** `TASK-0245`
- **Tracking Issue:** `#362`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0231, TASK-0233, TASK-0238, TASK-0242, TASK-0243, TASK-0244`
- **Size estimate:** `5 files / ~300 lines`
- **Planned PR:** 4/5, into `feat/frontend-overhaul`

## Technical Objective

Replace session detail (read and edit), with delete `Dialog` and a three-button `BottomSheet` for a duplicated session (decision 2), and remove the legacy editor parts.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../requirements/user-stories/US-0033-first-light-workouts.md) AC-4, AC-5, AC-6, AC-11, `apps/mobile/src/app/(app)/workouts/[id].tsx`, `apps/mobile/src/features/workouts/WorkoutEditorView.tsx`, `apps/mobile/src/features/workouts/SessionDetailView.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/workouts/[id].tsx`, `apps/mobile/src/features/workouts/WorkoutEditor.tsx` (removed), `apps/mobile/src/features/workouts/ExercisePickerModal.tsx` (removed), `apps/mobile/src/features/workouts/ExerciseBlockCard.tsx` (removed), `apps/mobile/src/features/workouts/NumericCell.tsx` (removed) (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Swap read and edit modes.
2. Keep `Save as template`, `Duplicate`, `Delete`, and the record message.
3. Add the three-choice sheet (close means continue editing).
4. Remove legacy files with no importers.
5. Adapt `workouts-flow`, `save-as-template`, `workouts-catalog-history` (picker), and entry point tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Adapted tests pass. Record in this file every removed `testID` value, following the `testID` rule of the story (AC-13). Before the PR is merged, check the swapped screens at `390px` and desktop in `umbra` and `aphelion`.

- **From TASK-0229:** removed picker `testID` values: `custom-exercise-error-banner-message`, `custom-exercise-error-banner-dismiss`, and the `SelectField` `-label` and `-option-<value>` ids.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Android Back and swipe rules with a duplicated session.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: pending.
