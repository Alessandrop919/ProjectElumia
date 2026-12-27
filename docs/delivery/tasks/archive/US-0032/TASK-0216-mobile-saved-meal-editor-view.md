# TASK-0216: Mobile: First Light SavedMealEditorView and discard guard

- **ID:** `TASK-0216`
- **Tracking Issue:** `#327`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0214`, `TASK-0215`
- **Size estimate:** `2 files / ~250 lines`
- **Planned PR:** 3/5, into `feat/frontend-overhaul`

## Technical Objective

Build `SavedMealEditorView` and `useSavedMealDiscardGuard` using First Light `TextField`, `Button`, `LoadError`, `Dialog` (replacing `ConfirmModal`), `SavedMealItemsSection`, and `SavedMealFoodPickerSheet`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-8, AC-10, AC-11, `apps/mobile/src/features/nutrition/SavedMealEditor.tsx`, `apps/mobile/src/features/nutrition/SavedMealItemsSection.tsx`, `apps/mobile/src/features/nutrition/SavedMealFoodPickerSheet.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/SavedMealEditorView.tsx`, `apps/mobile/src/features/nutrition/__tests__/SavedMealEditorView.test.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files NOT to touch:** `apps/mobile/src/features/nutrition/SavedMealEditor.tsx`, `apps/mobile/src/app/(app)/nutrition/saved-meals/**`, `apps/mobile/src/components/**`

## Execution Plan

1. Implement `SavedMealEditorView` with meal name `TextField` (`1–80` chars, no control chars), `SavedMealItemsSection`, `SavedMealFoodPickerSheet`, dirty tracking (`itemsUnchangedFromInitial`), `preservedSnapshot` integrity for existing/captured items, `saveLockRef`, `401` silence, and server `fieldErrors.name` mapping.
2. Implement `useSavedMealDiscardGuard` using First Light `Dialog` (`saved-meal-discard-*`), `BackHandler`, and `<Stack.Screen options={{ gestureEnabled: !dirty && !busy }} />`.
3. Export conversion helpers (`savedMealItemFromResponse`, `savedMealItemFromDiaryEntry`, `navigateBackToSavedMeals`, `MAX_SAVED_MEAL_ITEMS`), add to kit, and write unit tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Unit tests pass for validation, `preservedSnapshot` retention, cap blocking, and discard dialog.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; three test gaps and the kit preview fixed).

**Deviations to assess:** save error uses `LoadError` "Try again" instead of a dismissible banner; `saved-meal-discard-modal` testID is now `saved-meal-discard`, and `saved-meal-save-error-{message,dismiss}` no longer exist; `mode` prop removed; optional `loadCustom`/`searchOff` props added for the kit; `SavedMealItemDraft` moved out of the legacy editor (imports updated in `SavedMealItemsSection.tsx`, its test and `KitScreen.tsx`).
