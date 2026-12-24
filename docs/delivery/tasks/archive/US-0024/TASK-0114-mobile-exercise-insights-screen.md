# TASK-0114: Mobile: Exercise Insights Route, Summary, Records & States

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0114`
- **Tracking Issue:** `#173`
- **Parent User Story:** `US-0024` (`#169`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0113`
- **Size estimate:** `4 files / ~290 lines`

## Technical Objective

Add the route `/(app)/workouts/insights/[exerciseId]` and `ExerciseInsightsView`: header, summary card, personal record timeline, loading/empty/error/`404` states, refetch on focus, and `formatPace` in `units.ts`. Add `'insights/[exerciseId]'` to the disposable screens in `open-history.ts` (`AC-3`–`AC-5`, `AC-7`, `AC-9`–`AC-11`). The history list is `TASK-0115`.

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md), [apps/mobile/README.md](../../../../../apps/mobile/README.md)
  - [us-0024-exercise-insights.md](../../../../designs/features/us-0024-exercise-insights.md) — Sections 4.1–4.4 (lines 214–247)
  - `apps/mobile/src/features/workouts/TemplatesPanel.tsx` (focus reload and error pattern); `apps/mobile/src/app/(app)/workouts/exercises.tsx` lines 336–342 (back pattern)
- **Files to create / modify:**
  - Create `apps/mobile/src/app/(app)/workouts/insights/[exerciseId].tsx`
  - Create `apps/mobile/src/features/workouts/ExerciseInsightsView.tsx`
  - Modify `apps/mobile/src/features/workouts/units.ts` (`formatPace`)
  - Modify `apps/mobile/src/features/workouts/open-history.ts`
  - Tests: create `apps/mobile/src/features/workouts/__tests__/exercise-insights.test.tsx`; extend `units.test.ts` and `history-navigation.test.tsx`
- **Files NOT to touch:** `HistoryPanel.tsx`, `workouts/[id].tsx`, `workouts/exercises.tsx` (`TASK-0116`), `packages/api-client/**`, `apps/mobile/package.json`.

## Execution Plan

1. Add `formatPace(secondsPerKm, unitSystem)` returning `m:ss /km` or `m:ss /mi`.
2. Build `ExerciseInsightsView` calling `getExerciseInsights` on focus: header, summary tiles (`—` for `null`, no e1RM when `null`), record rows that push the session.
3. Add the states of design Section 4.3 and the thin route file.
4. Add the route name to `open-history.ts`; write the tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`.
- **Expected verification outcomes:**
  - `formatPace` in metric and imperial, including a value under one minute and rounding at `:59.95`.
  - Strength and cardio summaries in both unit systems; no e1RM shown when `best_e1rm_kg` is `null`.
  - Loading, empty ("No sessions with this exercise yet"), error with retry, `404`; refocus triggers a new request.
  - A record row pushes `/(app)/workouts/<session_id>`.
  - Real-router `History` from `Home` with insights above the index dismisses it (as in `history-navigation.test.tsx`); the dock stays visible on insights.

## Security and Data Impact

- **Data / Auth / Storage:** read-only through the generated client; no storage.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a wrong route-name string in `open-history.ts` silently keeps the stack non-disposable; covered by the real-router test.
- **Rollback strategy:** delete the new files and revert `units.ts` and `open-history.ts`.

## Review

- [x] Independent review verdict: `PASS` (round 1, isolated reviewer; 0 blocking findings, 1 non-blocking `Nice to have`, fixed after review: `notFound` cleared on later load errors, regression test added).
