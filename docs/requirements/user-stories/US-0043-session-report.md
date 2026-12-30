# US-0043: Session Report

- **ID:** `US-0043`
- **Tracking Issue:** `#447`
- **Status:** `In Review`
- **Priority:** `Medium`
- **Impacted Areas:** `api, api-client, mobile`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.5 (Session report) and Section 3.13 (Estimated calories burned); user feedback of 2026-12-28
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 8.3, 8.4; `us-0042-body-data.md` (written by `TASK-0328`); [us-0024-exercise-insights.md](../../designs/features/us-0024-exercise-insights.md)

## Statement

**As a** user of Elumia
**I want** a workout report that starts with the big picture and then shows each exercise
**So that** I can understand how the session went and how each lift is progressing

## Context

The session detail opens with the set stars of all exercises together and, after saving, a banner about personal records. The user wants general information at the top, a clear section per exercise with its trend, and no banner.

## Acceptance Criteria

1. **AC-1 (Overview):** The top shows date and time, duration, muscle groups with their number of sets, volume or distance, number of exercises and sets, average RPE when at least one set has it, and the number of records. It shows no set stars and no chart.
2. **AC-2 (Exercise sections):** Each exercise has its own section with artwork, name, its sets in a compact line, and its trend. The name still opens Exercise Insights.
3. **AC-3 (Trend up to the session):** The trend shows the latest 8 sessions of that exercise up to and including this one, with this session selected at first. Later sessions are not shown.
4. **AC-4 (Records):** There is no banner. Records are marked with `★` in the overview and in the sections. Right after saving, those stars light up once. With reduced motion they are lit from the start.
5. **AC-5 (Calories):** With a duration and a body weight, the overview shows calories as an estimate, such as `≈ 320 kcal`. Without a weight it offers to add one. Without a duration it shows nothing.
6. **AC-6 (Same template):** When an earlier session of the same template exists and both have a volume, the overview shows the change in volume from the latest of them. Otherwise it shows nothing.
7. **AC-7 (Partial failure):** When one trend does not load, its section says so and offers to retry. The rest of the report stays usable.
8. **AC-8 (Regression):** Edit, duplicate, save as template, delete, and notes work as today. Record rules do not change. No package is added.

## Out of Scope

- Calories recorded by the watch, and matching them with Elumia workouts (`US-0017`).
- Changing nutrition targets from calories burned.
- External Activities, which keep their own detail.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0042` (body weight and energy rules)
- **Technical and security constraints:** the estimate is computed by the API from the current weight, so past estimates change with it; it is not stored
- **New packages:** none.
- **Delivery order:** `US-0038` to `US-0045` run one at a time, in this order: several change the same files.

## Derived Tasks

Two PRs: 1/2 `apps/api` (`0337`–`0339`), 2/2 `apps/mobile` (`0340`–`0344`).

- [ ] [`TASK-0337`](../../delivery/tasks/archive/US-0043/TASK-0337-api-exercise-history-until.md) (`#486`)
- [ ] [`TASK-0338`](../../delivery/tasks/archive/US-0043/TASK-0338-api-session-calories-estimate.md) (`#487`)
- [ ] [`TASK-0339`](../../delivery/tasks/archive/US-0043/TASK-0339-api-previous-template-volume.md) (`#488`)
- [ ] [`TASK-0340`](../../delivery/tasks/archive/US-0043/TASK-0340-mobile-session-overview.md) (`#489`)
- [ ] [`TASK-0341`](../../delivery/tasks/archive/US-0043/TASK-0341-mobile-session-exercise-card.md) (`#490`)
- [ ] [`TASK-0342`](../../delivery/tasks/archive/US-0043/TASK-0342-mobile-session-report-page.md) (`#491`)
- [ ] [`TASK-0343`](../../delivery/tasks/archive/US-0043/TASK-0343-mobile-record-stars-light-up.md) (`#492`)
- [ ] [`TASK-0344`](../../delivery/tasks/archive/US-0043/TASK-0344-mobile-session-calories-comparison.md) (`#493`)

## Definition of Ready Checklist

- [ ] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
