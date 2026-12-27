# TASK-0197: Mobile: Shared week parts

- **ID:** `TASK-0197`
- **Tracking Issue:** `#305`
- **Parent User Story:** `US-0031` (`#303`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0196`
- **Size estimate:** `4 files / ~200 lines`
- **Planned PR:** 1/2, into `feat/frontend-overhaul`

## Technical Objective

Move the row of seven moons and the texts about a week out of `Home`, so that the briefing uses the same ones. `Home` looks and behaves as before.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0031](../../../../requirements/user-stories/US-0031-first-light-weekly-briefing.md) AC-2, AC-6, `apps/mobile/src/features/home/WeekSection.tsx`, `apps/mobile/src/app/(app)/home/index.tsx` (weekday and month names)
- **Files to create / modify:** `apps/mobile/src/features/observatory/week-text.ts`, `apps/mobile/src/features/observatory/DayPicker.tsx`, `apps/mobile/src/features/home/WeekSection.tsx`, `apps/mobile/src/app/(app)/home/index.tsx`, plus tests beside the code
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, `apps/mobile/src/ui/**`, and every other screen

## Execution Plan

1. Move weekday and month names, the change text, and the sleep text to `week-text.ts`; add the date of a day and of a week in words.
2. Move the day moons to `DayPicker`, with the selected date and the `testID` prefix as props.
3. Use both in `Home`, keeping every text, name, and `testID`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Existing `Home` tests pass with no change to their expectations. Week dates within a month, across two months, and across two years.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a visible change on `Home`.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no findings).
