# TASK-0115: Mobile: Exercise History List with Pagination

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0115`
- **Tracking Issue:** `#174`
- **Parent User Story:** `US-0024` (`#169`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0114`
- **Size estimate:** `2 files / ~430 lines`

## Technical Objective

Add `ExerciseHistoryList`, rendering `listExerciseHistory` pages in `ExerciseInsightsView`: one card per session newest first, every set with the best set marked `BEST`, the `[pr: ★]` tag for record events, `Load more`, and a card press that opens the session (`AC-6`, `AC-10`, `AC-11`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0024-exercise-insights.md](../../../../designs/features/us-0024-exercise-insights.md) — Section 4.2 item 4 and Sections 4.3–4.4 (lines 224–247)
  - `apps/mobile/src/features/workouts/HistoryPanel.tsx` lines 490–510 (`Load more` pattern); `ExerciseInsightsView.tsx` (from `TASK-0114`)
- **Files to create / modify:**
  - Create `apps/mobile/src/features/workouts/ExerciseHistoryList.tsx`
  - Modify `apps/mobile/src/features/workouts/ExerciseInsightsView.tsx` (render the list, reset it on focus)
  - Tests: extend `apps/mobile/src/features/workouts/__tests__/exercise-insights.test.tsx`
- **Files NOT to touch:** `HistoryPanel.tsx`, `workouts/[id].tsx`, `workouts/exercises.tsx`, `units.ts`, `packages/api-client/**`.

## Execution Plan

1. Build `ExerciseHistoryList`: first page of 20, `Load more` appending with `offset`, error banner that keeps loaded pages.
2. Render set values with `formatWeight`/`formatDistance`/`formatDuration`; mark `is_best` and `is_record_event` per design Section 4.2.
3. Wire it into `ExerciseInsightsView` so a refocus resets pagination; write the tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`.
- **Expected verification outcomes:** `Load more` requests `offset=20` and hides when `has_more` is false; a `Load more` failure keeps loaded cards; exactly one `BEST` per card; `[pr: ★]` only on record events; card press pushes the session; refocus restarts from `offset=0`; imperial values shown in `lb`/`mi`.

## Security and Data Impact

- **Data / Auth / Storage:** read-only; no storage.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a stale page appended after refocus; guard with a request token.
- **Rollback strategy:** delete the component and revert the view wiring.

## Review

- [x] Independent review verdict: `PASS` (round 1, isolated reviewer; 0 findings).
