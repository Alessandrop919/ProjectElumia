# TASK-0200: Mobile: Briefing days section

- **ID:** `TASK-0200`
- **Tracking Issue:** `#308`
- **Parent User Story:** `US-0031` (`#303`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0199`
- **Size estimate:** `2 files / ~250 lines`
- **Planned PR:** 1/2, into `feat/frontend-overhaul`

## Technical Objective

Build the section with the seven moons and the details and links of the selected day. It receives ready-made data and callbacks and makes no request.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0031](../../../../requirements/user-stories/US-0031-first-light-weekly-briefing.md) AC-6, AC-7, `apps/mobile/src/features/observatory/DayPicker.tsx`, `apps/mobile/src/features/observatory/WeeklyBriefingView.tsx` (`DayRow` and its use of `activity-labels.ts`), `apps/mobile/src/features/observatory/week-text.ts`
- **Files to create / modify:** `apps/mobile/src/features/observatory/DaysSection.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus tests beside the code
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Select today, or the last day of a past week; keep the chosen date when the same week reloads.
2. Show weekday, date, score, and the sleep, HRV, and steps that exist, with rest day and values not counted yet.
3. List workouts, External Activities, and diary with the values of AC-7, as links of at least `44`, each named with its date; without workouts, link to the history.
4. A future day has a text and no links.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Training day, rest day, today with uncounted steps and meals, meals without targets, future day, several workouts, records of zero and above, missing durations, External Activity, day without any data, selection kept after a reload.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** links to the wrong day after a change of selection.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; the extra divider above the first day link was removed; deviations below accepted).

Deviations to assess:

- A day the user picked stays picked after a reload, today included; `Home` goes back to following today when today is tapped.
- A past or current day without workouts reads as a rest day, today included, as in the old view.
- `README.md` in `apps/mobile` changed, outside the task's file list.
