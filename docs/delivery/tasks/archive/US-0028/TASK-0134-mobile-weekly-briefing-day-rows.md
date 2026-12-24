# TASK-0134: Mobile: Weekly Briefing Day Rows and Links

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0134`
- **Tracking Issue:** `#205`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0133`
- **Size estimate:** `1 file / ~200 lines`

## Technical Objective

Add `OBS.03 // DAILY ALIGNMENT`: seven day rows with scores, tags, watch metrics, and links to workouts, External Activities, and the diary (`AC-4`, `AC-8`, `AC-10`, `AC-11`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 4.3, *Day row* (lines 381–390)
  - `apps/mobile/src/features/observatory/WeeklyBriefingView.tsx`
  - `apps/mobile/src/features/nutrition/open-nutrition-diary.ts`
  - `apps/mobile/src/features/health/activity-labels.ts`
- **Files to create / modify:**
  - Modify `apps/mobile/src/features/observatory/WeeklyBriefingView.tsx` (row component not exported)
  - Tests: extend `apps/mobile/src/features/observatory/__tests__/weekly-briefing.test.tsx`
- **Files NOT to touch:** `open-nutrition-diary.ts`, `open-history.ts`, `activity-labels.ts`, and workout or nutrition screens.

## Execution Plan

1. Render the seven rows with score or `—`, tags, and the sleep, HRV, and steps line.
2. Add the links side by side, using `withAnchor` and the parent tabs state.
3. Mark today's uncounted meals and steps, and remove links from future days.
4. Write the tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`.
- **Expected verification outcomes:**
  - Each workout, External Activity, and diary link opens the right route, with the diary on that day's date; a day without workouts links to history.
  - `[rest]`, `[in progress]`, `[upcoming]`, and `[pr: ★ 2]` appear as text; External Activities say `Samsung Health`.
  - `not counted yet` for meals only with targets and no score, and for steps only when `steps_counted` is `false`.
  - Future days have no links; no link is nested inside another.

## Security and Data Impact

- **Data / Auth / Storage:** no direct database access; data goes through the generated client.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** nested pressable elements break Web and screen readers; covered by the layout rule.
- **Rollback strategy:** revert the view to its `TASK-0133` state.

## Review

- [x] Independent review verdict: `PASS` (round 2; 2 findings resolved: accessibility labels, parent tab state test).
