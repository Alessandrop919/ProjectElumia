# TASK-0211: Mobile: Replace NutritionLookupScreen with First Light

- **ID:** `TASK-0211`
- **Tracking Issue:** `#322`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0205`, `TASK-0210`
- **Size estimate:** `2 files / ~280 lines`
- **Planned PR:** 2/5, into `feat/frontend-overhaul`

## Technical Objective

Replace `apps/mobile/src/app/(app)/nutrition/lookup.tsx` with First Light `Screen`, `IconButton` back, `FoodLookupSections`, and shared `LogFoodSheet`, removing legacy Observatory components and inline `LogFoodSheet`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-5, AC-10, AC-11, `apps/mobile/src/app/(app)/nutrition/lookup.tsx`, `apps/mobile/src/features/nutrition/FoodLookupSections.tsx`, `apps/mobile/src/features/nutrition/LogFoodSheet.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/nutrition/lookup.tsx`, `apps/mobile/src/features/nutrition/__tests__/food-lookup.test.tsx`
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`

## Execution Plan

1. Rebuild `lookup.tsx` with `Screen`, `IconButton` back, `FoodLookupSections`, and `LogFoodSheet`; import `firstRouteParam` from `formatting.ts`.
2. Preserve 350ms debounced search, focus reload of Custom Foods, independent stale-request guards, `401` silence, barcode lookup + prefill navigation to `custom-foods/new?return_to=...`, and post-log return to diary.
3. Adapt `food-lookup.test.tsx` and run mobile checks.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All food lookup tests pass with zero legacy imports.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS`.
