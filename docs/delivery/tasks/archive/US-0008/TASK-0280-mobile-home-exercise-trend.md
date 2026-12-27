# TASK-0280: Mobile: exercise trend on Home

- **ID:** `TASK-0280`
- **Tracking Issue:** `#410`
- **Parent User Story:** `US-0008` (`#251`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0279`
- **Size estimate:** `3 files / ~150 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

Show on `Home` the trend of the exercise found in the most of the latest `20` sessions, with a link to its insights, and update the README (AC-8, AC-9, AC-11, AC-12).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0008](../../../../requirements/user-stories/US-0008-exercise-trend.md) Layout and AC-8 to AC-12; `apps/mobile/src/features/workouts/ExerciseTrendSection.tsx`; `apps/mobile/src/features/workouts/exercise-trend.ts`; `apps/mobile/src/features/home/WorkoutSection.tsx`
- **Files to create / modify:** `apps/mobile/src/features/home/TrendSection.tsx`, `apps/mobile/src/app/(app)/home/index.tsx`, `apps/mobile/README.md`; new test `TrendSection.test.tsx`; adapted tests `home-shell.test.tsx`, `history-navigation.test.tsx`, `ExerciseTrendSection.test.tsx` (one assertion from the TASK-0279 review)
- **Files NOT to touch:** the other `Home` sections, `apps/api/`, `supabase/`

## Execution Plan

1. Add `TrendSection`, with the states of the session list.
2. Load the sessions in `Home` and place the section last.
3. Update the README for `Home` and Exercise Insights.
4. Test the section and adapt the suites that render `Home`.

## Constraints

- `Home` asks `listWorkouts` with `limit=20`. `TrendSection` receives that load by props and shows its skeleton, its error, or its empty state (`Log a workout to see your trend here`). The heading is `Exercise trend` until the exercise is known. After a `401` only the heading remains: the empty state needs a list that has loaded.
- `ExerciseTrendSection` gets `key={exerciseId}`, because `useFocusLoad` keeps the old data during a reload.
- The section is last in the `side` column: last on phones, end of the second column from `960px`.
- Insights open with `withAnchor`, like the other links from `Home` to another tab.
- `testID` prefix `home-trend`; also `home-trend-section`, `home-trend-list-error`, and `home-trend-open-button`. Every present value stays.
- Before the PR is merged: check at `390px` and desktop in `umbra` and `aphelion`, once in the other 8 themes, at `200%` text size, and on a real phone (scroll starting on the chart, sideways drag, screen reader).

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** A failed list and a failed history are each retried alone and block no other section; a `401` on either shows no error and no empty state; no sessions shows the empty state; `Open insights` opens the exercise shown; when the exercise changes on refocus with the old request still open, the old values never appear under the new name. Both adapted suites must answer the two new requests, with a gesture root where the chart has data. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** `Home` makes two more requests on every focus.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no findings).
