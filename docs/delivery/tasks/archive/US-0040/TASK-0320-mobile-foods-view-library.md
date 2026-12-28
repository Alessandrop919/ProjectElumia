# TASK-0320: Mobile: show all my foods in Foods

- **ID:** `TASK-0320`
- **Tracking Issue:** `#469`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0315`, `TASK-0316`, `TASK-0319`
- **Size estimate:** `2 files / ~220 lines`
- **Planned PR:** 4/4

## Technical Objective

`Foods` lists library and custom foods together with their photo (AC-1, AC-2, AC-7, AC-8, AC-9).

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/nutrition/CustomFoodsView.tsx`; `packages/api-client/README.md` (SDK list)
- **Files to create / modify:** `apps/mobile/src/features/nutrition/CustomFoodsView.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `apps/mobile/src/features/nutrition/__tests__/CustomFoodsView.test.tsx`, `apps/mobile/src/features/nutrition/__tests__/custom-foods.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Load the list from the new endpoint, keeping search, pagination, and errors. Update the sample data of the design kit.
2. Show `Edit` and `Delete` on custom foods, and `Remove` on library foods with a text that says the diary does not change.
3. Show the credit and licence of the photos once on the page.
4. Update the texts that speak only of custom foods.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover both kinds of food, removal and its failure, search, the next page, and the empty state.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 1; one Should fix resolved: `apps/mobile/README.md`, outside File Scope, now names the food photo host in the Network and CSP lines)
- Deviations to assess: `apps/mobile/src/features/nutrition/__tests__/saved-meals-panel.test.tsx` (outside File Scope) has one mock line that also answers `/v1/nutrition/library`; the change is 309 added and 94 removed lines including tests, against an estimate of ~220 without them.
