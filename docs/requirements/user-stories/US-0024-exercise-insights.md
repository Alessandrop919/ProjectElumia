# US-0024: Exercise Insights — Per-Exercise History, Personal Record Timeline & Estimated One-Rep Max

> **Note (Partially Superseded):** The look and layout of the `Workouts` screens described here are replaced by [US-0033](US-0033-first-light-workouts.md). Data, rules, routes, and endpoints are unchanged.

- **ID:** `US-0024`
- **Tracking Issue:** `#169`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `Medium`
- **Impacted Areas:** `api, api-client, mobile, docs`
- **Origin / Product Vision:** [docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 3.9 (*Workout Insights*), extending Section 3.5 (*Workouts Core*, backend-computed `[pr: ★]` badges)
- **Related Designs / ADRs:** [us-0024-exercise-insights.md](../../designs/features/us-0024-exercise-insights.md) (`Approved`), [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md) (`Approved`), [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

## Statement

**As an** authenticated ProjectElumia user who logs workouts regularly
**I want** a dedicated page for each exercise showing my history with it, my personal record timeline, and an estimated one-rep max
**So that** I can see whether I am progressing on a specific movement without scrolling through every past session

## Context

`US-0004` stores every set of every session and computes `[pr: ★]` badges on the backend, but the user can only see an exercise's history by opening sessions one at a time. This story adds a read-only Exercise Insights page, computed from the data that already exists. It needs no new table.

**Terms**

- **Best set:** the set of an exercise, within one session, that ranks highest by the same rule `US-0004` uses for personal records.
- **Estimated one-rep max (e1RM):** an estimate of the maximum weight that could be lifted for one repetition, computed from a set's weight and repetitions with the Epley formula `weight_kg × (1 + reps / 30)`. A set of exactly one repetition has an e1RM equal to its weight.
- **Personal record event:** a session in which an exercise set a new personal record by the `US-0004` rule.

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

### Data and rules

1. **AC-1 (Isolation):** Given two authenticated users, when either requests insights for an exercise, then only their own sessions are used, enforced by the API and by PostgreSQL `FORCE ROW LEVEL SECURITY`. Another user's custom exercise behaves as nonexistent (`404 not_found`).
2. **AC-2 (Sources):** Given a user with Elumia sessions and External Activities, when insights are computed, then only Elumia sessions are used. External Activities are never counted, consistent with Section 3.7 of the brief.
3. **AC-3 (Summary for strength):** Given a strength exercise, when its insights are returned, then they include the number of sessions containing it, the date of the first and last session, the all-time heaviest weight, the most repetitions in one set, and the best e1RM. Bodyweight sets without a weight report repetitions only.
4. **AC-4 (e1RM limits):** Given a strength set, when its e1RM is computed, then it is computed only for sets with a weight greater than zero and `1..12` repetitions. Other sets have no e1RM and are never shown as one. The e1RM is computed on the backend from `weight_kg` and displayed according to `profiles.unit_system`.
5. **AC-5 (Summary for cardio):** Given a cardio exercise, when its insights are returned, then they include the number of sessions, the date of the first and last session, the longest distance, the longest duration, and the best average pace for entries that have both a distance and a duration. Distance and pace are displayed according to `profiles.unit_system`.
6. **AC-6 (Session history):** Given an exercise, when its history is requested, then the sessions containing it are returned newest first, paginated with the same `limit`/`offset` limits as `GET /v1/workouts`. Each entry shows the session date, title, every set of that exercise, its best set, and a `[pr: ★]` tag when that session was a personal record event.
7. **AC-7 (Personal record timeline):** Given an exercise, when its insights are returned, then the list of personal record events is included in date order, each with the date, the record value, and a link to the session.

### Experience

8. **AC-8 (Entry points):** Given a session detail, a History card, or the exercise catalog, when the user taps an exercise, then its Exercise Insights page opens. Standard and custom exercises are both supported.
9. **AC-9 (States):** Given the Exercise Insights page, when data is loading, missing, or fails to load, then a loading state, an empty state for an exercise never logged ("No sessions with this exercise yet"), and a retryable error state are shown.
10. **AC-10 (Navigation):** Given a history entry or a personal record event, when the user taps it, then the session detail opens.
11. **AC-11 (Freshness):** Given the user creates, edits, or deletes a session containing the exercise, when they return to its Exercise Insights page, then the values reflect the change.

### Integration

12. **AC-12 (Contract and regression):** Given the completed story, when the checks mandated by the impacted areas run, then the OpenAPI export has no drift, `@elumia/api-client` builds, and API, RLS integration, and mobile tests pass. Existing `[pr: ★]` badges and the Weekly Workout Summary are unchanged.

## Out of Scope

- Multi-session charts of load, volume, or e1RM — `US-0008` (Progress Trends).
- Comparing exercises with each other or with other users.
- Automatic progression or weight suggestions beyond those already in `US-0005`.
- Changing how personal records are defined in `US-0004`.
- Using External Activities or health archive data.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0004` (`Done`), ADR-0001, ADR-0002.
- **Technical and security constraints:**
  - No new table, migration, or RLS policy is expected; if the design finds one necessary, it requires explicit human approval first.
  - Query inputs (exercise identifier, pagination) are validated at the API boundary.
  - No new dependency is approved by this story.
  - The experience must work on iOS, Android, and Web and follow [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md).

## Resolved Design Points

Chosen by the user on 2026-12-20 and recorded in [us-0024-exercise-insights.md](../../designs/features/us-0024-exercise-insights.md) (`D1`–`D3`):

- **Endpoints:** two operations: a summary with the personal record timeline, and a separate paginated history.
- **History entry content:** every set of the exercise in that session, with the best set flagged.
- **Entry points:** session detail, History cards, and the exercise catalog, as in `AC-8`; Section 3.9 of the brief is aligned.

## Derived Tasks

- [x] [`TASK-0111`](../../delivery/tasks/archive/US-0024/TASK-0111-api-exercise-insights-summary-endpoint.md) (`#170`)
- [x] [`TASK-0112`](../../delivery/tasks/archive/US-0024/TASK-0112-api-exercise-history-endpoint.md) (`#171`)
- [x] [`TASK-0113`](../../delivery/tasks/archive/US-0024/TASK-0113-api-client-exercise-insights-openapi-codegen.md) (`#172`)
- [x] [`TASK-0114`](../../delivery/tasks/archive/US-0024/TASK-0114-mobile-exercise-insights-screen.md) (`#173`)
- [x] [`TASK-0115`](../../delivery/tasks/archive/US-0024/TASK-0115-mobile-exercise-history-list.md) (`#174`)
- [x] [`TASK-0116`](../../delivery/tasks/archive/US-0024/TASK-0116-mobile-exercise-insights-entry-points.md) (`#175`)
- [x] [`TASK-0117`](../../delivery/tasks/archive/US-0024/TASK-0117-docs-readme-sync-us-0024.md) (`#176`)

## Definition of Ready Checklist

- [x] Product scope approved in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.9).
- [x] Testable acceptance criteria and explicit *Out of Scope* defined.
- [x] Technical design approved ([us-0024-exercise-insights.md](../../designs/features/us-0024-exercise-insights.md), 2026-12-20).
- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
