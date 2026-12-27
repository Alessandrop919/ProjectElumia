# US-0008: Exercise Trend

- **ID:** `US-0008`
- **Tracking Issue:** `#251`
- **Status:** `In Review`
- **Priority:** `Medium`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Sections 3.4 and 3.12
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 7, 8.4, and 10, [us-0024-exercise-insights.md](../../designs/features/us-0024-exercise-insights.md)

## Statement

**As a** user who trains regularly
**I want** to see how my best set of an exercise changes from session to session
**So that** I can tell at a glance whether I am progressing

## Context

`GET /v1/exercises/{exercise_id}/history` already returns every session with an exercise, newest first, with the best set marked (`is_best`) and the record sessions marked (`is_record_event`). `US-0029` already built the chart, which is shown only in the kit. This story feeds it with real data and places it on two screens. It changes only the mobile app and documents.

**Measure:** the one value of the best set that the chart draws: weight, repetitions, distance, or duration.

## Layout

Exercise Insights, between `Summary` and `Personal records`:

```text
Trend
Weight of the best set, last 8 sessions

80 kg   18 December · 6 reps · personal record
                                      |  *
                  *-----.-----*-------.--|
     .-----*-----/                       |
1 session without a weight is left out
```

`Home`, last section:

```text
Barbell Bench Press
Weight of the best set, last 8 sessions

80 kg   18 December · 6 reps · personal record
     (chart)

[ Open insights ]
```

## Acceptance Criteria

1. **AC-1 (Points):** Given an exercise with history, when its trend is shown, then the latest `8` sessions are read, and those with the measure of AC-2 are drawn oldest to newest, one point each, using the set marked `is_best`. The newest drawn session starts selected.
2. **AC-2 (One measure):** Given those sessions, when the chart is drawn, then it uses the one measure that most of them have: weight or repetitions for strength, distance or duration for cardio. A best set with a weight above zero counts as weight only, and one with a distance above zero counts as distance only. Ties choose weight or distance. The other sessions are not drawn. The text above the chart names the measure and how many sessions were read, and a text below it says how many are left out and why, when there are any.
3. **AC-3 (Values):** Weight and distance follow `profiles.unit_system`, and every value reads as in the rest of `Workouts` (`72.5 kg`, `176.4 lb`, `5.00 km`, `25:00`, `1 rep`, `12 reps`). The date is the day of the session on the device, as in the history below the chart, with the year when it is not the current one.
4. **AC-4 (Records):** Drawn sessions with `is_record_event` are drawn as a star and named as a personal record in text.
5. **AC-5 (Reading a point):** Given the chart, when the user touches, drags, uses the arrow keys, or adjusts it with a screen reader, then the value and date of the selected session are shown and announced. With a weight the repetitions of the same set are shown too, and with a distance its duration.
6. **AC-6 (Few points):** One session shows one point, equal values show a flat line at mid height, and no session shows an empty state.
7. **AC-7 (Exercise Insights):** Given an exercise with sessions, when its insights open, then the trend appears between `Summary` and `Personal records`. An exercise never logged keeps its present empty state, with no chart.
8. **AC-8 (Home):** Given Elumia sessions, when `Home` opens, then its last section shows the trend of the exercise found in the most of the latest `20` sessions. An exercise in several blocks of one session counts once. Ties choose the exercise with the most recent session, then the one that comes first in that session. One action opens the insights of that exercise. Without sessions the section shows an empty state.
9. **AC-9 (States):** The first load shows a skeleton. An error can be retried, keeps the data already on screen, and never blocks the rest of the screen. A `401` shows no error. Data reloads on focus, an older response never replaces a newer one, and the values of one exercise never appear under the name of another.
10. **AC-10 (Vertical scale):** Given the same sessions, when the unit system changes, then the shape of the line does not. A small change is drawn as small: the range always includes a fixed margin for the measure, as in `DESIGN_SYSTEM.md` Section 8.4.
11. **AC-11 (Accessibility):** The section has a heading, the chart has a name with the exercise and the measure, nothing is conveyed by color alone, targets are at least `44 × 44`, a vertical drag on the chart scrolls the page, and the section is usable at `200%` text size.
12. **AC-12 (Regression):** Summary, records, paginated history, and every other `Home` section keep their behavior, requests, and `testID` values. Routes and API contracts do not change.

## Out of Scope

- Total volume, weekly load, or distance across exercises; e1RM or pace as a measure; comparisons; forecasts; a date range selector.
- Choosing which exercise or measure is shown.
- Opening a session from a point: the history below the chart already links to it.
- External Activities, and any API, schema, or dependency change.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0004`, `US-0024`, `US-0029`, `US-0030`, `US-0033`.
- **Technical and security constraints:** read-only. Both requests already exist and are isolated per user by the API and RLS. No value is stored on the device or logged.

## Approved Decisions

Approved by the user on 2026-12-27.

1. **Reading above the chart:** the value, the date, and the rest of the best set, so a record with the same weight and more repetitions explains itself.
2. **`Home` section:** an `Open insights` button opens the existing page of the exercise.
3. **Vertical scale:** a fixed margin for each measure (`2` kg, `2` repetitions, `0.2` km, `60` seconds) instead of `2` for all.

**Known limit:** the `Home` rule counts sessions, not importance. A warm-up logged in every workout is the exercise shown.

## Derived Tasks

- [ ] [`TASK-0276`](../../delivery/tasks/archive/US-0008/TASK-0276-docs-exercise-trend-texts.md) (`#406`)
- [ ] [`TASK-0277`](../../delivery/tasks/archive/US-0008/TASK-0277-mobile-exercise-trend-point-texts.md) (`#407`)
- [ ] [`TASK-0278`](../../delivery/tasks/archive/US-0008/TASK-0278-mobile-exercise-trend-rules.md) (`#408`)
- [ ] [`TASK-0279`](../../delivery/tasks/archive/US-0008/TASK-0279-mobile-exercise-trend-section.md) (`#409`)
- [ ] [`TASK-0280`](../../delivery/tasks/archive/US-0008/TASK-0280-mobile-home-exercise-trend.md) (`#410`)

## Definition of Ready Checklist

- [x] Tasks planned and every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) satisfied before moving to `Ready`.
