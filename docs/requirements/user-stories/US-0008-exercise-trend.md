# US-0008: Exercise Trend

- **ID:** `US-0008`
- **Tracking Issue:** `#251`
- **Status:** `Draft`
- **Priority:** `Medium`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 3.12
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Section 8.4, [us-0024-exercise-insights.md](../../designs/features/us-0024-exercise-insights.md)

## Statement

**As a** user who trains regularly
**I want** to see how my best set of an exercise changes from session to session
**So that** I can tell at a glance whether I am progressing

## Context

`GET /v1/exercises/{exercise_id}/history` already returns every session with an exercise, newest first, with the best set marked (`is_best`) and the record sessions marked (`is_record_event`). This story draws that data.

## Acceptance Criteria

1. **AC-1 (Points):** Given an exercise with history, when its trend is shown, then the latest `8` sessions are read and drawn oldest to newest, one point each, using the set marked `is_best`.
2. **AC-2 (One measure):** Given those sessions, when the chart is drawn, then it uses the one measure that most of them have: weight or repetitions for strength, distance or duration for cardio. A best set with a weight counts as weight only, and one with a distance counts as distance only. Ties choose weight or distance. Sessions without that measure are not drawn, and the chart names the measure and says how many sessions are left out.
3. **AC-3 (Units):** Weight and distance follow `profiles.unit_system`.
4. **AC-4 (Records):** Sessions with `is_record_event` are drawn as a star and named as a personal record in text.
5. **AC-5 (Reading a point):** Given the chart, when the user touches, drags, uses the arrow keys, or adjusts it with a screen reader, then the value and date of the selected session are shown and announced.
6. **AC-6 (Few points):** One session shows one point, equal values show a flat line at mid height, and no session shows an empty state.
7. **AC-7 (Placement):** The trend appears on the Exercise Insights page, and on `Home` for the exercise found in the most of the latest `20` sessions (ties: the most recent).
8. **AC-8 (States):** Loading shows a skeleton. An error can be retried and never blocks the rest of the screen.

## Out of Scope

- Total volume, weekly load, or distance across exercises; comparisons; forecasts; a date range selector.
- External Activities, and any API, schema, or dependency change.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0004`, `US-0024`, `US-0029`.

## Derived Tasks

Planned at the start of Phase 3. `US-0029` supplies the chart component.

## Definition of Ready Checklist

- [ ] Tasks planned and every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) satisfied before moving to `Ready`.
