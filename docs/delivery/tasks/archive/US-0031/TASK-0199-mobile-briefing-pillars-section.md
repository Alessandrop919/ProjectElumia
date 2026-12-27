# TASK-0199: Mobile: Briefing pillars section

- **ID:** `TASK-0199`
- **Tracking Issue:** `#307`
- **Parent User Story:** `US-0031` (`#303`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0198`
- **Size estimate:** `2 files / ~280 lines`
- **Planned PR:** 1/2, into `feat/frontend-overhaul`

## Technical Objective

Build the section with the score and details of the three pillars, and the actions for missing data. It receives ready-made data and makes no request.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0031](../../../../requirements/user-stories/US-0031-first-light-weekly-briefing.md) AC-5, `apps/mobile/src/features/observatory/WeeklyBriefingView.tsx` (pillar details), `apps/mobile/src/features/workouts/units.ts`, `apps/mobile/src/features/nutrition/formatting.ts`
- **Files to create / modify:** `apps/mobile/src/features/observatory/PillarsSection.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus tests beside the code
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Show each pillar with its heading and its score, or `No score`.
2. Show the details of each pillar as name and value, leaving out averages that are missing.
3. Explain a missing HRV score: baseline still building, or no HRV this week.
4. Offer the nutrition targets without targets, and the integrations without any watch data.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Metric and imperial units, no targets, no watch data, watch data that does not count yet, HRV without a baseline, a pillar with score `0`.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** watch data without a score hidden behind the integrations action; the old test cases cover it and are carried over.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no findings; deviations below accepted).

Deviations to assess:

- Nutrition without targets: `Days logged` shows above the action when at least one day is logged.
- A missing sleep or steps average leaves out the whole detail, including its day count and target.
- Sleep minutes are zero-padded (`6h 00m`); the old view wrote `6h 0m`.
- `README.md` in `apps/mobile` changed, outside the task's file list.
