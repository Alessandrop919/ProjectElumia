# TASK-0130: Mobile: Weekly Alignment Hero Card on Home

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0130`
- **Tracking Issue:** `#201`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0127`, `TASK-0128`, `TASK-0129`
- **Size estimate:** `3 files / ~290 lines`

## Technical Objective

Add the `OBS.00 // WEEKLY ALIGNMENT` card at the top of `Home`, opening a minimal `Weekly Briefing` route that `TASK-0133` completes (`AC-7`, `AC-9`, `AC-12`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 4.2 (lines 361–372) and lines 472–478 (affected tests)
  - `apps/mobile/src/app/(app)/home/index.tsx` (`WeeklySummaryCard` loading pattern)
  - `apps/mobile/src/features/observatory/AlignmentRing.tsx`
- **Files to create / modify:**
  - Create `apps/mobile/src/features/observatory/WeeklyAlignmentHeroCard.tsx`
  - Create `apps/mobile/src/app/(app)/home/weekly-briefing.tsx` (title and Back only)
  - Modify `apps/mobile/src/app/(app)/home/index.tsx` (first card)
  - Tests: `weekly-alignment-card.test.tsx`, `home-shell.test.tsx`, `targets-and-home-card.test.tsx`
- **Files NOT to touch:** the `SEC.03` card and header (`TASK-0131`), `DailyNutritionCard.tsx`, and `packages/api-client/**`.

## Execution Plan

1. Load the current week on focus, ignoring stale responses.
2. Render the ring, change, status, three bars, formula, and targets, all from server values.
3. Add the loading, retryable error, and empty states.
4. Insert the card and add the minimal route.
5. Answer the briefing request in the shared mocks; stop finding focus effects by position.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`.
- **Expected verification outcomes:**
  - Scores with one, two, and three pillars; a missing pillar shows the text `N/A`; no data shows `—`.
  - `[delta: +6]`, a negative change, and `[prev: n/a]`; `[status: in progress]` on the current week.
  - A failed briefing leaves the other cards working, and retry reloads it; refocus sends a new request.
  - Tapping the card opens `/(app)/home/weekly-briefing`.

## Security and Data Impact

- **Data / Auth / Storage:** no direct database access; data goes through the generated client.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a new focus effect breaks tests that rely on effect order; fixed in step 5.
- **Rollback strategy:** delete the two new files and revert `home/index.tsx`.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings; the suggested Home isolation test was added).
