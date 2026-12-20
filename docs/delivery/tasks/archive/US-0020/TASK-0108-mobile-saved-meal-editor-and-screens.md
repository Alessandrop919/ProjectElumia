# TASK-0108: Mobile: Saved Meal Editor, From-Slot Capture & Detail/Edit Screens

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0108`
- **Tracking Issue:** `#162`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0104`, `TASK-0107`
- **Size estimate:** `3 files / ~290 lines`

## Technical Objective

Implement `SavedMealEditor.tsx`, `(app)/nutrition/saved-meals/new.tsx` (create from scratch or capture an existing diary slot via `?from_date=&from_slot=` using `createSavedMealFromSlot` when unchanged & `<= 30` items, or inline `<= 30` item-cap trim + `createSavedMeal` when `31..100` items or edited), and `(app)/nutrition/saved-meals/[id].tsx` (inspect, edit, delete with confirmation, and apply) (`AC-8`, `AC-9`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 4.2 (`saved-meals/*` routes) & Section 4.4 (`Saved Meals Panel & Editor`; lines 629–630, 668–670)
  - `apps/mobile/src/features/nutrition/SavedMealsPanel.tsx` *(created in `TASK-0107`)*
- **Files to create / modify:**
  - Create `apps/mobile/src/features/nutrition/SavedMealEditor.tsx`
  - Create `apps/mobile/src/app/(app)/nutrition/saved-meals/new.tsx`
  - Create `apps/mobile/src/app/(app)/nutrition/saved-meals/[id].tsx`
  - Create `apps/mobile/src/features/nutrition/__tests__/saved-meal-editor.test.tsx` *(test)*
- **Files NOT to touch:** `apps/mobile/src/app/(app)/nutrition/index.tsx`, `apps/mobile/src/features/nutrition/DiaryPanel.tsx`, `apps/api/**`.

## Execution Plan

1. Create `SavedMealEditor.tsx` supporting meal name (`1..80`), adding foods (Custom Foods + OFF search), editing per-item `quantity_g` (`0.1..5000g`, localized comma decimals), reordering/removing items (`1..30`), live macro rollup, inline `<= 30` item-cap notice when pre-populated with `> 30` items, unsaved-changes discard guard, and preserving state on validation/`409`/network errors.
2. Create `saved-meals/new.tsx` supporting both blank creation (`createSavedMeal`) and `?from_date=&from_slot=` capture (`createSavedMealFromSlot` when saved unchanged with `<= 30` items; `createSavedMeal` when items were edited or trimmed from `> 30`).
3. Create `saved-meals/[id].tsx` loading `getSavedMeal`, submitting `updateSavedMeal` (preserving inline snapshots on existing custom items per `CUJ 4`), explicit delete confirmation (`deleteSavedMeal`), and `Apply` trigger.
4. Add `saved-meal-editor.test.tsx` covering `from-slot` unchanged vs. `> 30`-item trim, preserved custom-food snapshots on `PUT`, error state preservation, and delete confirmation.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:** Jest tests fail if `> 30`-item slot capture fails to show the cap notice or attempts to submit `> 30` items, if `PUT` strips existing item `snapshot` fields, if validation/`409` errors clear editor state, or if delete executes without confirmation.

## Security and Data Impact

- **Data / Auth / Storage:** Uses generated `@elumia/api-client` (`createSavedMeal`, `createSavedMealFromSlot`, `getSavedMeal`, `updateSavedMeal`, `deleteSavedMeal`, `applySavedMeal`); source diary slots are never mutated on capture (`AC-8`).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Omitting `snapshot` on existing custom-food items during `updateSavedMeal` would trigger live re-snapshotting instead of preserving historical macros (`CUJ 4`).
- **Rollback strategy:** Delete the 3 created source files and `saved-meal-editor.test.tsx`.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings; 2 `Nice to have` items logged on `#162`).
