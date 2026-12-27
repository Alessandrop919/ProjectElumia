# TASK-0218: Mobile: First Light EditDiaryEntrySheet with Undo toast

- **ID:** `TASK-0218`
- **Tracking Issue:** `#329`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0204`
- **Size estimate:** `2 files / ~220 lines`
- **Planned PR:** 4/5, into `feat/frontend-overhaul`

## Technical Objective

Build the First Light `EditDiaryEntrySheet` (`BottomSheet`) with live scaled macro preview, quantity input (`0.1–5,000 g`), meal slot `ChipGroup`, Save, and Delete with a `Toast` offering `Undo` (re-creating the entry from its saved snapshot via `createNutritionDiaryEntry`).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-3, AC-9, AC-11, `apps/mobile/src/features/nutrition/EditDiaryEntryModal.tsx`, `apps/mobile/src/ui/primitives/Toast.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/EditDiaryEntrySheet.tsx`, `apps/mobile/src/features/nutrition/__tests__/EditDiaryEntrySheet.test.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files NOT to touch:** `apps/mobile/src/features/nutrition/EditDiaryEntryModal.tsx`, `apps/mobile/src/features/nutrition/DiaryPanel.tsx`, `apps/mobile/src/components/**`

## Execution Plan

1. Implement `EditDiaryEntrySheet` with `BottomSheet`, food name/brand, live scaled 4-macro preview, quantity `TextField`, `ChipGroup` meal slot, `LoadError`, `Cancel`, `Save`, and `Delete` (`danger` variant).
2. On delete success, close the sheet, notify `onDeleted`, and show a `Toast` with `Undo` that re-creates the entry via `createNutritionDiaryEntry` (using its `per 100g` snapshot, date, slot, and quantity) and triggers `onRestored` to reload the day.
3. Preserve `busyRef` concurrency lock, `401` silence, server `fieldErrors.quantity_g` mapping, and `edit-entry-*` / `edit-diary-entry-modal` `testID`s. Add to kit and write unit tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Unit tests verify save, invalid quantity rejection, delete, and `Undo` restoring the deleted entry snapshot.

## Security and Data Impact

- **Data / Auth / Storage:** none (reuses existing `updateNutritionDiaryEntry`, `deleteNutritionDiaryEntry`, and `createNutritionDiaryEntry`).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Undo re-creation uses a new entry UUID; diary reload refreshes IDs cleanly.
- **Rollback strategy:** revert the task commit.

## Review

Limit accepted by the user (AC-3): the API takes a snapshot only for Open Food Facts items. `Undo` on a `custom` entry re-creates it from the current Custom Food values; if the Custom Food was deleted, the toast says it cannot be restored and offers no `Undo`.

Deviations to assess:

- The kit preview is a second button inside the "Log food" section, not its own section.
- A failed `Undo` shows an error toast with no retry.
- `onRestored` is captured at delete time; the caller must pass a reload that reads the current day.

- [x] Independent review verdict: `PASS` (round 2; round 1 asked for a delete error-response test, added with a reload after a failed `Undo`).
