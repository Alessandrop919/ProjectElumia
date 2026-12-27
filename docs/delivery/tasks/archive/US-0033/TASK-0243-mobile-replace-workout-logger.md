# TASK-0243: Mobile: Replace the logger and template start

- **ID:** `TASK-0243`
- **Tracking Issue:** `#360`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0242`
- **Size estimate:** `2 files / ~200 lines`
- **Planned PR:** 4/5, into `feat/frontend-overhaul`

## Technical Objective

Replace the logger and the template start states with the First Light editor view, keeping save, discard, and server error behavior.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-5, AC-6, AC-11, `apps/mobile/src/features/workouts/WorkoutLogger.tsx`, `apps/mobile/src/app/(app)/workouts/templates/[id]/start.tsx`, `apps/mobile/src/features/workouts/WorkoutEditorView.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/WorkoutLogger.tsx`, `apps/mobile/src/app/(app)/workouts/templates/[id]/start.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Swap the logger to the new view.
2. Keep discard guards (using `Dialog`, not `ConfirmModal`) and the record message.
3. Rebuild start loading and error states.
4. Adapt `template-start.test.tsx` and `workouts-flow.test.tsx` (logger).

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Adapted tests pass. Record in this file every removed `testID` value, following the `testID` rule of the story (AC-13).

### Removed `testID` values

Compared with the legacy logger and template start screens. The legacy editor, picker modal, and `ConfirmModal` stay for the session detail.

- `workout-discard-changes-modal` and `workout-remove-exercise-modal`, each with its card ids `-header`, `-code`, `-body`, `-corner-tl`, `-corner-br` (the `Dialog` uses the prefix itself and `-surface`).
- Card ids `-header`, `-code`, `-body`, `-corner-tl`, `-corner-br` of `workout-block-<n>` and `workout-empty-blocks-card`, plus `workout-empty-blocks-card-telemetry`.
- `block-<n>-thumb-bar` (artwork is drawn in `ink` only).
- `workout-title-input-prompt`, `workout-duration-input-unit`.
- `template-start-load-error-message` (the message is `template-start-load-error`).
- From the picker: `exercise-picker-search-prompt`, `exercise-picker-thumb-<slug|id>-bar`, `exercise-picker-error-message`.
- From the custom exercise form: the `custom-exercise-form-card` card ids `-header`, `-code`, `-telemetry`, `-body`, `-corner-tl`, `-corner-br`; `custom-exercise-name-input-prompt`; `custom-exercise-error-banner-message`, `custom-exercise-error-banner-dismiss`; `custom-exercise-muscle-group` and `custom-exercise-equipment` select ids `-label`, `-code`, `-menu`, `-search`, `-empty`, `-option-<value>` (chips are `<id>-<value>`).

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Losing unsaved-work protection or duplicate submissions.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (no findings).
