# US-0044: Home for a Past Day

- **ID:** `US-0044`
- **Tracking Issue:** `#448`
- **Status:** `In Review`
- **Priority:** `Medium`
- **Impacted Areas:** `api, api-client, mobile`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.4 (Authenticated `Home` screen); user feedback of 2026-12-28
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 5, 7; [US-0030](US-0030-first-light-home.md)

## Statement

**As a** user of Elumia
**I want** to open Home for yesterday or any past day
**So that** I can review that day, or complete it, as if it were today

## Context

`Home` always shows today. The diary and the weekly briefing can already be read for another date; the weekly workout totals cannot.

## Acceptance Criteria

1. **AC-1 (Choice):** Arrows beside the date move by one day. Pressing the date opens a calendar. Future days cannot be chosen, in `profiles.timezone`.
2. **AC-2 (Back to today):** On a past day, pressing the Elumia logo returns to today. No text is added beside it. Its accessible name is `Back to today`. On today the logo is not a button.
3. **AC-3 (Meals):** Calories, macros, and meals are those of the chosen day. The `+` of a meal and the meal pages use that date.
4. **AC-4 (Workouts):** On a past day the workout section shows the workouts of that day, or says there were none, in place of the next workout.
5. **AC-5 (Week):** The week section shows the week that contains the chosen day: score, moons, and training totals.
6. **AC-6 (Trend):** The exercise trend shows only on today.
7. **AC-7 (Dock action):** The central action of the dock still logs on today.
8. **AC-8 (Midnight and return):** Without a chosen day, `Home` moves to the new day after midnight. The chosen day stays while the user visits other screens and is forgotten when the app restarts.
9. **AC-9 (Fast changes):** When the user changes day quickly, only the data of the last chosen day is shown.

## Out of Scope

- Future days and planning.
- A date choice for the quick log sheet.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0041` (meal pages opened from `Home`)
- **Technical and security constraints:** the API parameter is optional, so existing calls do not change
- **New packages:** none.
- **Delivery order:** `US-0038` to `US-0045` run one at a time, in this order: several change the same files.

## Derived Tasks

Two PRs: 1/2 `apps/api` (`0345`), 2/2 `apps/mobile` (`0346`–`0349`).

- [ ] [`TASK-0345`](../../delivery/tasks/archive/US-0044/TASK-0345-api-workout-summary-week.md) (`#494`)
- [ ] [`TASK-0346`](../../delivery/tasks/archive/US-0044/TASK-0346-mobile-day-calendar-sheet.md) (`#495`)
- [ ] [`TASK-0347`](../../delivery/tasks/archive/US-0044/TASK-0347-mobile-home-day-header.md) (`#496`)
- [ ] [`TASK-0348`](../../delivery/tasks/archive/US-0044/TASK-0348-mobile-home-day-nutrition.md) (`#497`)
- [ ] [`TASK-0349`](../../delivery/tasks/archive/US-0044/TASK-0349-mobile-home-day-workouts-week.md) (`#498`)

## Definition of Ready Checklist

- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
