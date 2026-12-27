# US-0030: First Light Home

> **Note (Extended):** [US-0008](US-0008-exercise-trend.md) adds the exercise trend as the last section of `Home`, with two more requests that follow the rules of AC-10.

- **ID:** `US-0030`
- **Tracking Issue:** `#288`
- **Status:** `In Review`
- **Priority:** `High`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 3.4 (as amended by this story)
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 5, 7, 8, 9, and 12

## Statement

**As a** user opening Elumia
**I want** to see today's food, my next workout, and my week on one calm screen
**So that** I know where I stand and can act in one or two taps

## Context

`Home` is the first screen rebuilt with First Light. It shows three cards today: weekly alignment, daily nutrition, and weekly training. All data comes from existing endpoints; this story changes only the mobile app and documents.

## Acceptance Criteria

1. **AC-1 (Header):** Given an onboarded user, when `Home` opens, then the header shows the logo, today's date in `profiles.timezone`, and the avatar (initials when there is no image). Pressing the avatar opens `Profile`.
2. **AC-2 (Calories):** Given daily targets, when the diary of today loads, then the planet shows calories eaten against the target, and the main number shows the calories left, or over when the target is passed, with eaten and target beside it.
3. **AC-3 (Macros):** Given daily targets, when the user selects a macro from its moon or its row, then the main number shows grams left or over for that macro. Selecting it again restores calories.
4. **AC-4 (No targets):** Given no targets, when `Home` opens, then the planet stays dark, the main number is the calories eaten, macros show grams eaten without a target, and one action opens the targets screen.
5. **AC-5 (Meals):** Given the diary of today, when it loads, then the four meals are listed with food names and calories, or as empty. Each has an action that opens food search on that meal and on the diary's `today_date`. One action opens the diary.
6. **AC-6 (Next workout):** Given at least one template and no session performed today in `profiles.timezone`, when `Home` opens, then it proposes the template with the oldest `last_used_at`; if none was ever used, the one created first. It shows the name, exercises, number of sets, and last use, and `Start workout` opens the existing `templates/[id]/start` route.
7. **AC-7 (Other workout states):** Given a last session performed today, then the section reads `Done today` with title, sets, volume or distance, and records, and opens that session. Given no template and no session today, then one action opens `workouts/new`.
8. **AC-8 (Week):** Given the weekly briefing, when it loads, then the section shows the alignment score, the change from the previous week when there is one, and seven moon phases. Selecting a day shows its score, workouts, calories, and sleep, leaving out what is missing. One action opens the Weekly Briefing.
9. **AC-9 (Training totals):** Given the weekly summary, when it loads, then sessions, volume, distance, weeks in a row, records (when above zero), and the last session are shown in `profiles.unit_system`. The last session opens its detail.
10. **AC-10 (Independent states):** Each of the four requests has its own skeleton and its own error with retry, and never blocks another section. An error after a first load keeps the data on screen. A `401` shows no error. Data reloads when `Home` regains focus, and an older response never replaces a newer one.
11. **AC-11 (Layout):** One column up to `560px` wide on phones, two columns from `960px`. The sky continues behind the dock with no visible band. Tabs not yet migrated keep their background.
12. **AC-12 (Accessibility):** Every section has a heading, every drawing has its text equivalent, every target is at least `44 × 44`, and no information depends on color alone. The screen stays usable at `200%` text size.
13. **AC-13 (Regression):** Routes and API contracts do not change. `testID` values stay on elements that still exist; removed ones are listed in the task. The full mobile checks pass.
14. **AC-14 (Visual check):** The signed-in screen is compared with the approved preview at `390px` and on desktop in `umbra` and `aphelion`, and viewed once in the other eight themes. It is tried on a real phone, and the frame rate of the planet animation is recorded.

## Removed from Home

- Pillar bars, formula, and weekly targets: they stay on the Weekly Briefing.
- Greeting with name, email, and preferences line: they stay on `Profile`.
- `History` button: `Workouts` opens it.

## Out of Scope

- The Weekly Briefing screen, food search, and workout screens.
- Logging food without leaving `Home`, saved meals in one tap, and "same as yesterday".
- Live workout and the active workout pill (`US-0007`); the exercise trend (`US-0008`).
- Any API, schema, or dependency change.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0029`; amends the `Home` criteria of `US-0004` (AC-7), `US-0020` (AC-10), and `US-0028` (AC-9).
- **Constraints:** old and new components never share the screen, so the new sections are built apart and replace the old screen in one task.

## Derived Tasks

- [ ] `TASK-0185` — [Docs: Approved texts for the First Light Home](../../delivery/tasks/archive/US-0030/TASK-0185-docs-first-light-home-approved-texts.md) (`#289`)
- [ ] `TASK-0186` — [Mobile: Loading hook for screen data](../../delivery/tasks/archive/US-0030/TASK-0186-mobile-focus-load-hook.md) (`#290`)
- [ ] `TASK-0187` — [Mobile: Screen structure and sky behind the dock](../../delivery/tasks/archive/US-0030/TASK-0187-mobile-first-light-screen.md) (`#291`)
- [ ] `TASK-0188` — [Mobile: Icon button](../../delivery/tasks/archive/US-0030/TASK-0188-mobile-icon-button-primitive.md) (`#292`)
- [ ] `TASK-0189` — [Mobile: Load error](../../delivery/tasks/archive/US-0030/TASK-0189-mobile-load-error-primitive.md) (`#293`)
- [ ] `TASK-0190` — [Mobile: Avatar](../../delivery/tasks/archive/US-0030/TASK-0190-mobile-avatar-primitive.md) (`#294`)
- [ ] `TASK-0191` — [Mobile: Home day section](../../delivery/tasks/archive/US-0030/TASK-0191-mobile-home-day-section.md) (`#295`)
- [ ] `TASK-0192` — [Mobile: Home meals section](../../delivery/tasks/archive/US-0030/TASK-0192-mobile-home-meals-section.md) (`#296`)
- [ ] `TASK-0193` — [Mobile: Home workout section](../../delivery/tasks/archive/US-0030/TASK-0193-mobile-home-workout-section.md) (`#297`)
- [ ] `TASK-0194` — [Mobile: Home week section](../../delivery/tasks/archive/US-0030/TASK-0194-mobile-home-week-section.md) (`#298`)
- [ ] `TASK-0195` — [Mobile: Replace Home](../../delivery/tasks/archive/US-0030/TASK-0195-mobile-replace-home.md) (`#299`)

## Definition of Ready Checklist

- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md).
