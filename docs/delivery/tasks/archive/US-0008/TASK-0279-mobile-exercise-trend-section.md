# TASK-0279: Mobile: exercise trend on Exercise Insights

- **ID:** `TASK-0279`
- **Tracking Issue:** `#409`
- **Parent User Story:** `US-0008` (`#251`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0278`
- **Size estimate:** `3 files / ~180 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

Add the trend section that loads its own history, with every state, and place it in Exercise Insights between `Summary` and `Personal records` (AC-1, AC-2, AC-4 to AC-7, AC-9, AC-11, AC-12).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0008](../../../../requirements/user-stories/US-0008-exercise-trend.md) Layout and Acceptance Criteria; `apps/mobile/src/features/workouts/exercise-trend.ts`; `apps/mobile/src/lib/useFocusLoad.ts`; `apps/mobile/src/features/workouts/ExerciseHistorySection.tsx` lines 74-105
- **Files to create / modify:** `apps/mobile/src/features/workouts/ExerciseTrendSection.tsx`, `apps/mobile/src/features/workouts/ExerciseInsightsView.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; new test `ExerciseTrendSection.test.tsx`; adapted tests `exercise-insights.test.tsx`, `KitScreen.test.tsx`
- **Files NOT to touch:** `apps/mobile/src/features/workouts/ExerciseHistorySection.tsx`, `apps/api/`, `supabase/`

## Execution Plan

1. Build the section with its heading, texts, chart, skeleton, error, and optional open action.
2. Place it in Exercise Insights.
3. Show it in the kit with a sample request.
4. Test the states and adapt the existing suites.

## Constraints

- Props: exercise ID, name, modality, unit system, heading, `testID` prefix, optional open action, and a replaceable request for the kit, as in `ExerciseHistorySection`.
- It uses `useFocusLoad` with its own request (`limit=8`, `offset=0`). It does not read the pages of `ExerciseHistorySection`, so an error in one does not affect the other. `shortcut:` the page asks for the newest sessions twice; share one request if the page gets slow.
- With no data, no error, and no load running (a `401`), only the heading remains.
- `testID` prefix `insights-trend`, with `-chart`, `-value`, `-date`, `-empty`, `-loading`, `-error`, and `-left-out`. Every present value stays.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Skeleton, error with retry, data kept after a failed reload, and a `401` with no error and no empty state; `limit=8` and `offset=0` are sent; the open action is called and is absent on Insights; history pagination is unchanged. `exercise-insights.test.tsx` counts history requests and takes the last focus effect as the one of the page, so both must be adapted, and the chart needs a gesture root. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a drag on the chart can block page scrolling; check it on a real phone before the merge.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no `Must fix` or `Should fix`).
