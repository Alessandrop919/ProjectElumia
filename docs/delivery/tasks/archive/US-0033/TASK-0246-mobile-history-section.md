# TASK-0246: Mobile: First Light HistorySection

- **ID:** `TASK-0246`
- **Tracking Issue:** `#363`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0227, TASK-0228`
- **Size estimate:** `2 files / ~300 lines`
- **Planned PR:** 5/5, into `feat/frontend-overhaul`

## Technical Objective

Build the history section: type filters, session and External Activity cards, set stars, `Load more`, and duplicate lock.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-2, AC-11, `apps/mobile/src/features/workouts/HistoryPanel.tsx`, `apps/mobile/src/features/workouts/set-star-groups.ts`, `apps/mobile/src/features/workouts/open-history.ts`
- **Files to create / modify:** `apps/mobile/src/features/workouts/HistorySection.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Build filters and cards in date order.
2. Keep refresh on focus, pagination, stale response protection, and the single-request `Duplicate` lock.
3. Show it in the kit and add tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** New tests pass.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Stale responses over newer ones.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (3 Nice to have across TASK-0246..0249: template card heading fixed, native heading check and a stale API docstring deferred).
