# TASK-0233: Mobile: Replace exercise insights

- **ID:** `TASK-0233`
- **Tracking Issue:** `#350`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0228, TASK-0232`
- **Size estimate:** `2 files / ~290 lines`
- **Planned PR:** 2/5, into `feat/frontend-overhaul`

## Technical Objective

Rebuild `ExerciseInsightsView` with First Light and remove `ExerciseHistoryList.tsx`. No chart is added.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../requirements/user-stories/US-0033-first-light-workouts.md) AC-9, AC-11, `apps/mobile/src/features/workouts/ExerciseInsightsView.tsx`, `apps/mobile/src/features/workouts/ExerciseHistorySection.tsx`, `apps/mobile/src/features/workouts/ExerciseArtwork.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/ExerciseInsightsView.tsx`, `apps/mobile/src/features/workouts/ExerciseHistoryList.tsx` (removed) (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Rebuild summary values and the record timeline.
2. Use `ExerciseHistorySection` and keep refresh on return.
3. Remove the legacy list.
4. Adapt `exercise-insights.test.tsx`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Adapted tests pass. Record in this file every removed `testID` value, following the `testID` rule of the story (AC-13).

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** testID drift on removed wrappers.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: pending.
