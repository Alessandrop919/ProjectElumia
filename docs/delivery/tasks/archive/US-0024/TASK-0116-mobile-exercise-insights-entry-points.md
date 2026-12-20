# TASK-0116: Mobile: Exercise Insights Entry Points (Session Detail, History Card, Catalog)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0116`
- **Tracking Issue:** `#175`
- **Parent User Story:** `US-0024` (`#169`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `3 files / ~150 lines`

## Technical Objective

Make exercises open `/(app)/workouts/insights/<exercise_id>` from the session detail block header (read mode only), each History card exercise row (after splitting the card so rows are sibling links outside the session pressable), and the catalog row body (`AC-8`). Navigation only: no API call, so this runs in parallel with the API tasks.

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0024-exercise-insights.md](../../../../designs/features/us-0024-exercise-insights.md) — Section 4.5 (lines 249–259)
  - `apps/mobile/src/features/workouts/HistoryPanel.tsx` lines 100–130 (`describeSession`) and 400–470 (card)
- **Files to create / modify:**
  - Modify `apps/mobile/src/app/(app)/workouts/[id].tsx` (block header link in read mode)
  - Modify `apps/mobile/src/features/workouts/HistoryPanel.tsx` (card split, row links, `describeSession` without the exercise list)
  - Modify `apps/mobile/src/app/(app)/workouts/exercises.tsx` (row body link; `Edit`/`Delete` unchanged)
  - Tests: create `apps/mobile/src/features/workouts/__tests__/exercise-insights-entry-points.test.tsx`; update assertions in `workouts-catalog-history.test.tsx` affected by the card split
- **Files NOT to touch:** `open-history.ts`, `units.ts`, `ExerciseInsightsView.tsx`, `workouts/insights/**` (`TASK-0114`/`TASK-0115`), `packages/api-client/**`.

## Execution Plan

1. Session detail: make each block header a `Pressable` link in read mode only.
2. History card: the session `Pressable` keeps header, meta, and chart; exercise rows become sibling links; update `describeSession`.
3. Catalog: wrap the thumbnail and text in a link; keep the action buttons separate.
4. Links use `router.push`, `accessibilityRole="link"`, label `Open insights for <name>`; write the tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`.
- **Expected verification outcomes:**
  - Each entry point pushes `/(app)/workouts/insights/<exercise_id>` for a standard and a custom exercise.
  - Session detail in edit mode exposes no insights link.
  - History rows are accessible links not nested in the session pressable; pressing the card still opens the session; its label no longer lists exercises.
  - Catalog `Edit`/`Delete` still work without opening insights; existing History, catalog, and session tests pass.

## Security and Data Impact

- **Data / Auth / Storage:** `none` (navigation only).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** accessibility regression from nested pressables; covered by the role and nesting assertions. Until `TASK-0114` merges, the target route does not exist (tests mock the router).
- **Rollback strategy:** revert the three files.

## Review

- [x] Independent review verdict: `PASS`.
