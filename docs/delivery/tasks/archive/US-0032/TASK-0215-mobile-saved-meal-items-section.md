# TASK-0215: Mobile: First Light SavedMealItemsSection

- **ID:** `TASK-0215`
- **Tracking Issue:** `#326`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0203`
- **Size estimate:** `2 files / ~260 lines`
- **Planned PR:** 3/5, into `feat/frontend-overhaul`

## Technical Objective

Build the First Light `SavedMealItemsSection` rendering the live macro rollup, `>30` item cap notice, item rows with scaled macros, quantity `TextField`, move up/down, remove, and empty state.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-8, AC-11, `apps/mobile/src/features/nutrition/SavedMealEditor.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/SavedMealItemsSection.tsx`, `apps/mobile/src/features/nutrition/__tests__/SavedMealItemsSection.test.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files NOT to touch:** `apps/mobile/src/features/nutrition/SavedMealEditor.tsx`, `apps/mobile/src/components/**`

## Execution Plan

1. Implement `SavedMealItemsSection` with First Light typography, `1px` dividers, live rollup (`saved-meal-rollup-{kcal,protein,carbs,fat}`), `>30` item cap notice (`saved-meal-item-cap-notice`), `+ Add food` button (disabled at cap), and per-item rows with plain source label, quantity input, reorder, and remove controls.
2. Preserve `saved-meal-item-{index}*`, `saved-meal-add-food-button`, `saved-meal-items-error`, and `saved-meal-items-empty` `testID`s.
3. Add to `KitScreen.tsx` and write unit tests covering rollup calculation, cap notice at `>30`, reorder bounds, and remove.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Unit tests pass and all controls meet `44 × 44` touch targets.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings).
