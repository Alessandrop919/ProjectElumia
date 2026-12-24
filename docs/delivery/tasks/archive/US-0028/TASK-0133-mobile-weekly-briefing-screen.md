# TASK-0133: Mobile: Weekly Briefing Screen with Week Navigation and Pillars

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0133`
- **Tracking Issue:** `#204`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0130`
- **Size estimate:** `2 files / ~300 lines`

## Technical Objective

Build the `Weekly Briefing` screen: top bar with week navigation, `OBS.01 // ALIGNMENT INDEX`, `OBS.02 // PILLARS`, and all screen states. The day rows and the `Targets` button follow in `TASK-0134` and `TASK-0135` (`AC-7`, `AC-10`, `AC-12`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 4.3 (lines 374–381 and 394)
  - `apps/mobile/src/features/observatory/WeeklyAlignmentHeroCard.tsx`
  - `apps/mobile/src/features/workouts/units.ts`
  - `apps/mobile/src/features/nutrition/formatting.ts`
- **Files to create / modify:**
  - Create `apps/mobile/src/features/observatory/WeeklyBriefingView.tsx`
  - Modify `apps/mobile/src/app/(app)/home/weekly-briefing.tsx`
  - Tests: create `apps/mobile/src/features/observatory/__tests__/weekly-briefing.test.tsx`
- **Files NOT to touch:** `WeeklyAlignmentHeroCard.tsx`, `home/index.tsx`, `units.ts`, and `formatting.ts`.

## Execution Plan

1. Load the selected week on focus and on change, ignoring stale responses.
2. Add Back and `←` / dates / `→`, moving by 7 days with `stepIsoDate`.
3. Render the ring, change, formula, and pillar details with existing formatters; cross-tab links use `router.navigate(href, { withAnchor: true })`.
4. Add the loading, retryable error, and empty-week states; write the tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`.
- **Expected verification outcomes:**
  - One, two, and three pillars; metric and imperial units.
  - `←` requests the previous Monday; `→` is disabled on the current week.
  - Fast week changes never show an older response.
  - An empty week shows `—` and `No data for this week`; only the current one offers the two log buttons.
  - `Baseline building` against `No HRV this week`; refocus reloads.
  - The loading state appears; a failed load shows an error, and retry reloads the selected week.
  - Links open `/(app)/nutrition/targets` and `/(app)/profile/integrations` with `withAnchor`.

## Security and Data Impact

- **Data / Auth / Storage:** no direct database access; data goes through the generated client.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a late response for another week overwriting the screen; covered by a test. If the change outgrows the size estimate, stop and propose a split.
- **Rollback strategy:** delete the view and restore the minimal route.

## Review

- [x] Independent review verdict: `PASS` (round 2; fixed recovery rows hidden when data exists but no day is scored).
