# TASK-0213: Mobile: Replace custom-foods new and edit screens

- **ID:** `TASK-0213`
- **Tracking Issue:** `#324`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0212`
- **Size estimate:** `5 files / ~205 lines`
- **Planned PR:** 3/5, into `feat/frontend-overhaul`

## Technical Objective

Replace `custom-foods/new.tsx` and `custom-foods/[id].tsx` with First Light `Screen`, `IconButton` back, `Skeleton`, `LoadError`, and `CustomFoodFormView`, and remove legacy `CustomFoodForm.tsx`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-7, AC-10, AC-11, `apps/mobile/src/app/(app)/nutrition/custom-foods/new.tsx`, `apps/mobile/src/app/(app)/nutrition/custom-foods/[id].tsx`, `apps/mobile/src/features/nutrition/CustomFoodFormView.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/nutrition/custom-foods/new.tsx`, `apps/mobile/src/app/(app)/nutrition/custom-foods/[id].tsx`, `apps/mobile/src/app/(app)/nutrition/saved-meals/new.tsx` (`firstRouteParam` import -> `formatting.ts`), `apps/mobile/src/app/(app)/nutrition/saved-meals/[id].tsx` (`firstRouteParam` import -> `formatting.ts`), `apps/mobile/src/features/nutrition/__tests__/custom-foods.test.tsx`, remove `apps/mobile/src/features/nutrition/CustomFoodForm.tsx`, `apps/mobile/README.md` (file map, added in review)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`

## Execution Plan

1. Switch `firstRouteParam` imports in `saved-meals/new.tsx` and `saved-meals/[id].tsx` to `formatting.ts` (so legacy saved-meal screens never import a First Light UI file; `scanner.tsx` and `lookup.tsx` already switched in PR 2).
2. Rebuild `custom-foods/new.tsx` (preserving `barcode`, `name`, `brand`, `return_to` redirect) and `custom-foods/[id].tsx` (preserving paged lookup, not-found error, retry, and `401` silence) with First Light `Screen` and `CustomFoodFormView`.
3. Remove `CustomFoodForm.tsx`, adapt `custom-foods.test.tsx` (removing `custom-food-form-card` expectations), and run mobile checks.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Create and edit custom food screens pass all tests with zero legacy imports.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** `firstRouteParam` is imported by `saved-meals/new.tsx` and `[id].tsx`; update those import paths in the same task before deleting `CustomFoodForm.tsx`.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; stale README file map fixed).
