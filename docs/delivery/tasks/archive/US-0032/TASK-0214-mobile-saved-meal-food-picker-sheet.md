# TASK-0214: Mobile: First Light SavedMealFoodPickerSheet

- **ID:** `TASK-0214`
- **Tracking Issue:** `#325`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0203`
- **Size estimate:** `2 files / ~230 lines`
- **Planned PR:** 3/5, into `feat/frontend-overhaul`

## Technical Objective

Extract and build the First Light `SavedMealFoodPickerSheet` (`BottomSheet`) for adding Custom Foods or Open Food Facts items inside the Saved Meal editor.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-8, AC-10, `apps/mobile/src/features/nutrition/SavedMealEditor.tsx` (`FoodPickerModal`)
- **Files to create / modify:** `apps/mobile/src/features/nutrition/SavedMealFoodPickerSheet.tsx`, `apps/mobile/src/features/nutrition/__tests__/SavedMealFoodPickerSheet.test.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (plus `KitScreen.test.tsx`, `apps/mobile/README.md`, and `FoodLookupSections.tsx` exports, added during implementation and review)
- **Files NOT to touch:** `apps/mobile/src/features/nutrition/SavedMealEditor.tsx`, `apps/mobile/src/components/**`

## Execution Plan

1. Implement `SavedMealFoodPickerSheet` with `BottomSheet`, `TextField` search (300ms debounce), independent Custom Foods + Open Food Facts lists (`Skeleton`, `LoadError`, OFF `503` fallback keeping Custom Foods usable), stale-request guards, and `401` silence.
2. Preserve `saved-meal-food-picker-modal` and `saved-meal-picker-*` `testID`s; drop bracketed badges.
3. Add to `KitScreen.tsx` and write unit tests covering debounced search, OFF failure fallback, and item selection.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Unit tests pass for search, OFF fallback, and selection callbacks.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; duplicated row and skeleton reused from `FoodLookupSections.tsx`).
