# TASK-0232: Mobile: First Light ExerciseHistorySection

- **ID:** `TASK-0232`
- **Tracking Issue:** `#349`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0227`
- **Size estimate:** `2 files / ~260 lines`
- **Planned PR:** 2/5, into `feat/frontend-overhaul`

## Technical Objective

Build the insights history section: paginated session cards with sets, RPE, and records, linking to sessions.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-9, AC-11, `apps/mobile/src/features/workouts/ExerciseHistoryList.tsx`, `apps/mobile/src/features/workouts/units.ts`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/ExerciseHistorySection.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Build the cards and `Load more` with the current pagination rules.
2. Keep records as text with `★` and session links.
3. Cover loading, error, and empty states.
4. Show it in the kit and add tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** New tests cover pagination and stale responses.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Pagination and freshness logic must match the legacy list.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (no blocking findings).
