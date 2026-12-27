# TASK-0191: Mobile: Home day section

- **ID:** `TASK-0191`
- **Tracking Issue:** `#295`
- **Parent User Story:** `US-0030` (`#288`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0189`
- **Size estimate:** `2 files / ~220 lines`
- **Planned PR:** 2/3, into `feat/frontend-overhaul`

## Technical Objective

Build the section with the planet, the main number, and the macro row. It receives ready-made data and makes no request.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0030](../../../../requirements/user-stories/US-0030-first-light-home.md) AC-2, AC-3, AC-4, AC-10, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Sections 8.1 and 8.2, `apps/mobile/src/ui/celestial/DayPlanet.tsx`
- **Files to create / modify:** `apps/mobile/src/features/home/DaySection.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Show calories left or over, with eaten and target.
2. Selecting a macro from its moon or its row makes it the main number; selecting it again restores calories.
3. Without targets show what was eaten and the action to set targets.
4. Add skeleton and load error, keeping data already loaded.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Zero eaten, just under, exactly at, and just over the target, no targets, selection from both places, loading, error with and without data.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** rounding that disagrees between left, eaten, and target.
- **Rollback strategy:** revert the task commit.

## Review

Deviations to assess: the kit header list test gained two entries ("Home day" and the visually hidden section heading "Calories and macros today"); some texts ("Set targets", "kcal eaten", "g protein eaten", "Loading today's nutrition") are not in the preview; macro testIDs sit on the whole cell; `home-nutrition-kcal*` testIDs have no equivalent.

- [x] Independent review verdict: `PASS` (testID notes carried to TASK-0195).
