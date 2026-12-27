# TASK-0207: Mobile: Replace NutritionTargetsScreen with First Light

- **ID:** `TASK-0207`
- **Tracking Issue:** `#318`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0203`
- **Size estimate:** `2 files / ~240 lines`
- **Planned PR:** 2/5, into `feat/frontend-overhaul`

## Technical Objective

Replace `apps/mobile/src/app/(app)/nutrition/targets.tsx` with First Light (`Screen`, `IconButton` back, `TextField`s, `Skeleton`, `LoadError`, `Button`s) preserving all validation ranges, server field error mapping, and navigation behavior.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-4, AC-10, AC-11, `apps/mobile/src/app/(app)/nutrition/targets.tsx`, `apps/mobile/src/features/nutrition/__tests__/targets-and-home-card.test.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/nutrition/targets.tsx`, `apps/mobile/src/features/nutrition/__tests__/targets-and-home-card.test.tsx`
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`

## Execution Plan

1. Rebuild `targets.tsx` using `Screen`, `IconButton` back, `TextField` for calories (`500–15,000` whole) and protein/carbs/fat (`0–2,000` max 1 decimal), `SkeletonGroup`, `LoadError`, and `Button`s.
2. Remove Observatory card/codes (`NUT.00`, `nutrition-targets-card`) and legacy imports while preserving `targets-*` and `nutrition-targets-*` `testID`s.
3. Adapt `targets-and-home-card.test.tsx` and run mobile checks.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Targets screen passes validation, save, server field error, 401 silence, and retry tests with zero legacy imports.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS`.
