# TASK-0212: Mobile: First Light CustomFoodFormView

- **ID:** `TASK-0212`
- **Tracking Issue:** `#323`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0203`
- **Size estimate:** `2 files / ~250 lines`
- **Planned PR:** 3/5, into `feat/frontend-overhaul`

## Technical Objective

Build the First Light `CustomFoodFormView` (`TextField`s for name, brand, barcode, kcal/100g, protein/carbs/fat per 100g, `LoadError`, `Button`s) and export shared route helpers (`firstRouteParam`, `navigateBackToFoods`) apart from the legacy form so create/edit screens switch cleanly in `TASK-0213`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-7, AC-11, `apps/mobile/src/features/nutrition/CustomFoodForm.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/CustomFoodFormView.tsx`, `apps/mobile/src/features/nutrition/__tests__/CustomFoodFormView.test.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files NOT to touch:** `apps/mobile/src/features/nutrition/CustomFoodForm.tsx`, `apps/mobile/src/app/(app)/nutrition/custom-foods/**`, `apps/mobile/src/components/**`

## Execution Plan

1. Implement `CustomFoodFormView` with 7 First Light `TextField`s, exact validation bounds (`name` `1–120`, `brand` `1–80`, `barcode` `8|12|13|14` digits, `kcal` `0–1200`, macros `0–100`), null mapping for empty optional fields, concurrency lock, `401` silence, and server field error mapping.
2. Preserve `custom-food-*` `testID`s; drop Observatory card/codes.
3. Add to `KitScreen.tsx` and write unit tests for validation boundaries, decimal comma/dot parsing, and server field error display.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Unit tests pass for create and edit modes, invalid bounds, and server errors.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings).

**Deviations to assess:** `apps/mobile/src/ui/kit/__tests__/KitScreen.test.tsx` changed (one expected section title), although File Scope does not list it.
