# TASK-0217: Mobile: Replace saved-meals new and detail screens

- **ID:** `TASK-0217`
- **Tracking Issue:** `#328`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0206`, `TASK-0216`
- **Size estimate:** `4 files / ~290 lines`
- **Planned PR:** 4/5, into `feat/frontend-overhaul`

## Technical Objective

Replace `saved-meals/new.tsx` and `saved-meals/[id].tsx` with First Light `Screen`, `IconButton` back, `Skeleton`, `LoadError`, `SavedMealEditorView`, `ApplySavedMealSheet`, and `Dialog` delete confirmation, and remove legacy `SavedMealEditor.tsx`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-8, AC-10, AC-11, `apps/mobile/src/app/(app)/nutrition/saved-meals/new.tsx`, `apps/mobile/src/app/(app)/nutrition/saved-meals/[id].tsx`, `apps/mobile/src/features/nutrition/SavedMealEditorView.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/nutrition/saved-meals/new.tsx`, `apps/mobile/src/app/(app)/nutrition/saved-meals/[id].tsx`, `apps/mobile/src/features/nutrition/__tests__/saved-meal-editor.test.tsx`, remove `apps/mobile/src/features/nutrition/SavedMealEditor.tsx`
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`

## Execution Plan

1. Rebuild `saved-meals/new.tsx` (preserving `from_date`/`from_slot` capture, `createSavedMealFromSlot` fast path when items unchanged, invalid param handling, and discard guard).
2. Rebuild `saved-meals/[id].tsx` (removing inline duplicate `ApplySavedMealModal` in favor of shared `ApplySavedMealSheet`, replacing `ConfirmModal` with `Dialog`, and using `SavedMealEditorView`).
3. Remove legacy `SavedMealEditor.tsx`, adapt `saved-meal-editor.test.tsx`, and run mobile checks.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All saved meal create, slot-capture, detail, edit, apply, discard, and delete tests pass with zero legacy imports.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** `saved-meal-picker-{custom,off}-error-message` `testID`s no longer exist in `SavedMealFoodPickerSheet` (`LoadError`); assert on `saved-meal-picker-{custom,off}-error` in `saved-meal-editor.test.tsx` (AC-12 removed `testID`s). `saved-meal-discard-modal` is now `saved-meal-discard` and `saved-meal-save-error-{message,dismiss}` no longer exist (`SavedMealEditorView`).
- **Rollback strategy:** revert the task commit.

## Review

Removed `testID`s: `saved-meal-delete-modal` is now `saved-meal-delete`; `saved-meal-actions-card` and `saved-meal-delete-error-{message,dismiss}` no longer exist.

Deviations to assess:

- Invalid `from_date`/`from_slot` renders a plain alert text (`saved-meal-load-error`), not `LoadError`.
- "Try again" on a failed delete reopens the confirmation dialog.
- Apply from the detail screen returns to the diary; `Undo` on the toast deletes the entries but the diary reloads only on focus or date change.
- Apply with unsaved edits applies the stored meal and leaves without the discard dialog (same as before this task).

- [x] Independent review verdict: `PASS` (no Must fix). `Should fix` (stale diary after `Undo`) tracked in `TASK-0222`; `Nice to have`: disable `Apply` while there are unsaved edits.
