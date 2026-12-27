# TASK-0205: Mobile: Shared First Light LogFoodSheet

- **ID:** `TASK-0205`
- **Tracking Issue:** `#316`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0203`
- **Size estimate:** `3 files / ~246 lines`
- **Planned PR:** 1/5, into `feat/frontend-overhaul`

## Technical Objective

Build the shared First Light `LogFoodSheet` (`BottomSheet`) used by both Food Lookup and Barcode Scanner to log a custom food or Open Food Facts snapshot into a diary slot.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-5, AC-6, `apps/mobile/src/app/(app)/nutrition/lookup.tsx` (`LogFoodSheet`), `apps/mobile/src/features/nutrition/formatting.ts`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/LogFoodSheet.tsx`, `apps/mobile/src/features/nutrition/formatting.ts` (export `firstRouteParam`), `apps/mobile/src/features/nutrition/__tests__/LogFoodSheet.test.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files NOT to touch:** `apps/mobile/src/app/(app)/nutrition/lookup.tsx`, `apps/mobile/src/app/(app)/nutrition/scanner.tsx`, `apps/mobile/src/components/**`

## Execution Plan

1. Export pure `firstRouteParam` from `features/nutrition/formatting.ts` so screens migrated in PR 2–3 no longer depend on legacy `CustomFoodForm.tsx`.
2. Implement `LogFoodSheet` with `BottomSheet`, food name/brand, live scaled 4-macro preview (`computeScaledTotals`), `TextField` quantity input (`100` default, `0.1–5,000 g` dot or comma), `ChipGroup` meal slot selector, `LoadError`, `Cancel`, and `Log food` buttons.
2. Preserve concurrency lock (`submitLockRef`), `401` silent return, server `fieldErrors.quantity_g` mapping, custom vs OFF snapshot payload building, and `log-food-*` `testID`s.
3. Add to `KitScreen.tsx` and write unit tests covering valid submit (custom & OFF), invalid quantity bounds (`0`, `5001`), server error mapping, and lock while submitting.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All unit tests pass; sheet blocks dismissal while saving.

## Security and Data Impact

- **Data / Auth / Storage:** none (reuses existing `createNutritionDiaryEntry`).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** mismatched `testID`s when lookup/scanner adopt the sheet in PR 2.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (isolated `Independent Reviewer` found 0 Must/Should/Nice-to-have items).
