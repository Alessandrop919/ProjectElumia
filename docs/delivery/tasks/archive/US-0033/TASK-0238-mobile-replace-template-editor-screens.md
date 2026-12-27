# TASK-0238: Mobile: Replace template new and edit

- **ID:** `TASK-0238`
- **Tracking Issue:** `#355`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0237`
- **Size estimate:** `4 files / ~250 lines`
- **Planned PR:** 3/5, into `feat/frontend-overhaul`

## Technical Objective

Replace template new and edit (load, save, discard guard) with `TemplateEditorScreen` and remove `TemplateEditor.tsx`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-6, AC-7, AC-11, `apps/mobile/src/features/workouts/TemplateEditor.tsx`, `apps/mobile/src/features/workouts/TemplateEditorView.tsx`, `apps/mobile/src/app/(app)/workouts/templates/new.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/TemplateEditorScreen.tsx`, `apps/mobile/src/app/(app)/workouts/templates/new.tsx`, `apps/mobile/src/app/(app)/workouts/templates/[id]/edit.tsx`, `apps/mobile/src/features/workouts/TemplateEditor.tsx` (removed) (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Build the screen with load, save, and discard guard (Android Back and swipe), using `Dialog`, not `ConfirmModal`.
2. Point both routes to it, including save from a session.
3. Remove the legacy editor.
4. Adapt `templates-flow.test.tsx` and `save-as-template.test.tsx`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Adapted tests pass. Record in this file every removed `testID` value, following the `testID` rule of the story (AC-13).

### Removed `testID` values

Compared with the legacy editor screens. The legacy picker modal stays for the workout editor.

- `template-remove-exercise-modal` and `template-discard-changes-modal`, each with its card ids `-header`, `-code`, `-body`, `-corner-tl`, `-corner-br` (the `Dialog` uses the prefix itself and `-surface`).
- Card ids `-header`, `-code`, `-body`, `-corner-tl`, `-corner-br` of `workout-block-<n>` and `template-empty-blocks-card`.
- `block-<n>-thumb-bar` (artwork is drawn in `ink` only).
- `template-name-input-prompt`, `template-editor-not-found-message`, `template-editor-load-error-message`.
- From the picker: `exercise-picker-search-prompt`, `exercise-picker-thumb-<slug|id>-bar`, `exercise-picker-error-message`.
- From the custom exercise form: the `custom-exercise-form-card` card ids `-header`, `-code`, `-telemetry`, `-body`, `-corner-tl`, `-corner-br`; `custom-exercise-name-input-prompt`; `custom-exercise-error-banner-message`, `custom-exercise-error-banner-dismiss`; `custom-exercise-muscle-group` and `custom-exercise-equipment` select ids `-label`, `-code`, `-menu`, `-search`, `-empty`, `-option-<value>` (chips are `<id>-<value>`).

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Losing unsaved-work protection.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (round 2). Round 1: the stale-response test could not fail (Should fix, resolved with a reload-then-save test; 401 load tests made robust).
