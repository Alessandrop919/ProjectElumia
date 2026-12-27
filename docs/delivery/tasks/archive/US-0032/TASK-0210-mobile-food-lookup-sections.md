# TASK-0210: Mobile: First Light food lookup sections

- **ID:** `TASK-0210`
- **Tracking Issue:** `#321`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0203`
- **Size estimate:** `2 files / ~280 lines`
- **Planned PR:** 2/5, into `feat/frontend-overhaul`

## Technical Objective

Build presentational First Light food lookup sections (`FoodLookupSections.tsx`) for search/scan controls, collapsible manual barcode lookup + not-found prefill recovery, Custom Foods list with pagination, and Open Food Facts results with independent `503` fallback.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-5, AC-10, AC-11, `apps/mobile/src/app/(app)/nutrition/lookup.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/FoodLookupSections.tsx`, `apps/mobile/src/features/nutrition/__tests__/FoodLookupSections.test.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files NOT to touch:** `apps/mobile/src/app/(app)/nutrition/lookup.tsx`, `apps/mobile/src/components/**`

## Execution Plan

1. Build pure presentational sections using `TextField`, `IconButton`, `Button`, `LoadError`, `Skeleton`, and plain inline source labels (`Custom`, `Open Food Facts`).
2. Keep Custom Foods and Open Food Facts states independent so an OFF error never hides Custom Foods; hide `Scan barcode` on Web.
3. Add to `KitScreen.tsx` and write unit tests covering search, manual barcode not-found prefill, OFF unavailable fallback, and pagination.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Unit tests pass and all `lookup-*` `testID`s on surviving controls match `US-0032`.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS`.
