# US-0031: First Light Weekly Briefing

- **ID:** `US-0031`
- **Tracking Issue:** `#303`
- **Status:** `In Review`
- **Priority:** `High`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 3.10 (as amended by this story)
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 5, 7, 8.5, 9.1, 10, and 12; [us-0028-weekly-observatory-briefing.md](../../designs/features/us-0028-weekly-observatory-briefing.md)

## Statement

**As a** user looking back at a week
**I want** to see its score, what made it, and any of its days in plain words
**So that** I understand the week and can open the workout or the meals behind it

## Context

The Weekly Briefing (`US-0028`) opens from `Home`. It still has the old look, so `Home` leads from the new design into the old one. This story rebuilds the view. Scores, rules, routes, and API contracts stay as they are.

The approved preview does not contain this screen. The user approved the layout below on 2026-12-25, with one day shown at a time instead of seven open rows.

## Layout

```text
(back)  Weekly Briefing                 [Targets]

(<)          This week                       (>)
          21 to 27 December

80  alignment, up 6
Training 40%, nutrition 35%, recovery 25%

Training                                      75
  Sessions 3 of 4 · Volume · Distance · Records
Nutrition                                     82
  Days logged 4 of 4 · Calories · Protein
Recovery                                      86
  Sleep · HRV · Steps

Days
(moon) (moon) (moon) (moon) [moon] (dashed) (dashed)
   M      T      W      T      F       S        S

Friday 25 December, today                     98
6h 40m sleep, HRV 53 ms, 2,310 steps (not counted yet)
  Leg day, 1:04:00, 1 record                   >
  Diary, 1240 kcal, 86g protein                >
Meals not counted yet
```

From `960px`, the days are the second column.

## Acceptance Criteria

1. **AC-1 (Header):** Given the screen, when it opens, then it shows a back button, the title, and `Targets`. Back returns to the previous screen, or to `Home` when there is none.
2. **AC-2 (Weeks):** Given a loaded week, when the user presses previous or next, then the dates and content change to that week. The current week is labeled `This week`, and next is disabled on it. The dates read in words, including across two months or two years. A week that does not end in the current year also shows the year. Content of one week never appears under the dates of another.
3. **AC-3 (Score):** Given a week with a score, when it loads, then the score is the main number, with the change from the previous week when there is one, and the weight of each active pillar as sent by the API. The client computes no score.
4. **AC-4 (No score):** Given a week without a score, when it loads, then the screen says that there is no data for the week, never `0`. On the current week it offers `Log workout` and `Log food`. Food opens on today and on the meal that fits the hour in `profiles.timezone`, as from the dock (`DESIGN_SYSTEM.md` Section 9.1).
5. **AC-5 (Pillars):** Given a loaded week, then each pillar shows its score, or `No score`, and its details:
   - Training: sessions against the target, volume, distance, records, in `profiles.unit_system`.
   - Nutrition: days logged, average calories and protein against their targets. Without targets, one action opens the targets screen.
   - Recovery: sleep, HRV against its baseline, and steps against the target, each with its number of days. A missing HRV score says why. Without any watch data, one action opens the integrations screen.
6. **AC-6 (Days):** Given a loaded week, then seven moon phases show the daily scores, with the same control as on `Home`. Today is selected at first; in a past week, the last day is. The selected day shows its weekday, date, score or `No score`, and its sleep, HRV, and steps, leaving out what is missing. Today and rest days are named. Steps or meals of today that do not count yet say so. A future day says that it is not here yet, without actions.
7. **AC-7 (Links of a day):** Given a selected day that is past or today, then its workouts, External Activities, and diary open as they do now. Each workout shows its title, its duration when known, and its records when above zero. Each External Activity shows `Samsung Health`, its type, and its duration when known. The diary shows calories and protein. A day without workouts opens the workout history. Coming back shows the same week and day.
8. **AC-8 (Targets):** Given the `Targets` sheet, when the user saves whole numbers within the ranges of `US-0028` AC-3, then the profile is updated and the same week reloads. An invalid number is marked on its field and nothing is sent. A failed save shows a message, marks the fields that the server rejects, and keeps the sheet and what was typed. `Cancel` closes the sheet without saving. While saving, the sheet cannot be closed and `Cancel` is disabled.
9. **AC-9 (States):** The first load of each week shows a skeleton. An error shows a message with retry, and week navigation stays usable once the current week is known. An error after a load keeps the data on screen. A `401` shows no error. Data reloads when the screen regains focus, and an older response never replaces a newer one.
10. **AC-10 (Layout and accessibility):** One column up to `560px` wide, two from `960px`. The sky continues behind the dock. Every section has a heading, every target is at least `44 × 44`, no information depends on color alone, and the name of each day link includes its date. The name of each moon includes its weekday and score. The screen stays usable at `200%` text size.
11. **AC-11 (Regression):** Routes and API contracts do not change. `testID` values stay on elements that still exist; removed ones are listed in the task. The full mobile checks pass.
12. **AC-12 (Visual check):** The signed-in screen is viewed at `390px` and on desktop in `umbra` and `aphelion`, and once in the other eight themes, with a full week, an empty week, and the open sheet. The user receives the images before the merge.

## Removed from the Briefing

- The ring around the score. The main number carries the same value.
- The seven open rows. The number and the details are shown for the selected day; the other days show their moon.
- Pillar bars, mentioned in `US-0030`: the briefing never had them. The score of each pillar is a number.
- Section codes, bracketed tags, `n/a`, and dashes in place of missing values.

## Out of Scope

- Scoring rules, editable weights, and any API, schema, or dependency change.
- Charts over several weeks, and choosing a week from a calendar.
- The screens opened from the briefing: diary, workouts, nutrition targets, integrations.
- The same two targets on `Profile` (`US-0034`).

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0029`, `US-0030`; amends the view of `US-0028` AC-10 and AC-11.
- **Constraints:** old and new components never share the screen, so the new sections are built apart and replace the old view in one task.

## Derived Tasks

- [ ] [`TASK-0196`](../../delivery/tasks/archive/US-0031/TASK-0196-docs-first-light-briefing-approved-texts.md) (`#304`)
- [ ] [`TASK-0197`](../../delivery/tasks/archive/US-0031/TASK-0197-mobile-shared-week-parts.md) (`#305`)
- [ ] [`TASK-0198`](../../delivery/tasks/archive/US-0031/TASK-0198-mobile-briefing-score-section.md) (`#306`)
- [ ] [`TASK-0199`](../../delivery/tasks/archive/US-0031/TASK-0199-mobile-briefing-pillars-section.md) (`#307`)
- [ ] [`TASK-0200`](../../delivery/tasks/archive/US-0031/TASK-0200-mobile-briefing-days-section.md) (`#308`)
- [ ] [`TASK-0201`](../../delivery/tasks/archive/US-0031/TASK-0201-mobile-briefing-targets-sheet.md) (`#309`)
- [ ] [`TASK-0202`](../../delivery/tasks/archive/US-0031/TASK-0202-mobile-replace-weekly-briefing.md) (`#310`)

## Definition of Ready Checklist

- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md).
