# TASK-0194: Mobile: Home week section

- **ID:** `TASK-0194`
- **Tracking Issue:** `#298`
- **Parent User Story:** `US-0030` (`#288`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0185, TASK-0189`
- **Size estimate:** `3 files / ~250 lines`
- **Planned PR:** 2/3, into `feat/frontend-overhaul`

## Technical Objective

Build the week section: score, moon phases, day note, and training totals. It receives ready-made data from two requests, each with its own state. Correct the moon outline.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0030](../../../../requirements/user-stories/US-0030-first-light-home.md) AC-8, AC-9, AC-10, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 8.5, `apps/mobile/src/ui/celestial/MoonPhase.tsx`, `apps/mobile/src/features/workouts/units.ts`
- **Files to create / modify:** `apps/mobile/src/features/home/WeekSection.tsx`, `apps/mobile/src/ui/celestial/MoonPhase.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus tests beside the code
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Use `controlBorder` for the outline of a future day or a day without a score.
2. Show the score, the change when there is one, and seven selectable moons starting on today.
3. Write the note of the selected day, leaving out what is missing.
4. Show training totals and the last session.
5. Add skeleton and load error for each request.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** No score, no previous week, day without data, future day, one request failing alone, metric and imperial units.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** two requests in one section.
- **Rollback strategy:** revert the task commit.

## Review

Deviations to assess: the kit header list test gained "Home week" and "This week"; `MoonPhase` test updated; texts not fixed by the approved docs ("no change", "No score", "Open weekly briefing", "Last session", total labels); a past day with data but no score shows the data only; with no `in_progress` day the last day is selected; size above the estimate.

For TASK-0195: no card frame or horizontal padding around this section (seven 44px moons at 390px); share one summary request with the workout section; old testIDs `home-alignment-{ring,status-tag,train,fuel,recov,formula,targets}` (and bars), `home-weekly-status-tag`, `home-history-button` and the card code/telemetry IDs have no equivalent.

- [x] Independent review verdict: `PASS` (round 2; missing focus ring resolved).
