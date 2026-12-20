# US-0021: Weekly Muscle Group Balance

- **ID:** `US-0021`
- **Tracking Issue:** `pending`
- **Status:** `Draft` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `Medium`
- **Impacted Areas:** `api, api-client, mobile, docs`
- **Origin / Product Vision:** [docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — not yet in the brief; proposed extension of Section 3.5 (*Workouts Core*, `Home` Weekly Summary). Requires an owner-approved revision of the brief before this story can become `Ready`.
- **Related Designs / ADRs:** [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md) (`Approved`), [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

## Statement

**As an** authenticated ProjectElumia user who does strength training
**I want** to see how many sets I trained for each muscle group this week
**So that** I can spot neglected muscle groups and balance my training

## Context

Every exercise already has one `muscle_group` (`chest`, `back`, `legs`, `shoulders`, `arms`, `core`, `full_body`, `cardio`), set by the standard catalog or chosen by the user for a custom exercise. The Weekly Workout Summary from `US-0004` already computes ISO Monday–Sunday weeks in `profiles.timezone`. This story combines the two in a read-only balance view. It needs no new table.

**Terms**

- **Muscle group:** the existing `muscle_group` value of an exercise. Each exercise counts for exactly one group.
- **Strength group:** any muscle group except `cardio`.
- **Weekly sets:** the number of strength sets, in Elumia sessions performed in the current week, whose exercise belongs to a group.

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

### Data and rules

1. **AC-1 (Isolation):** Given two authenticated users, when either requests the muscle group balance, then only their own sessions are counted, enforced by the API and by PostgreSQL `FORCE ROW LEVEL SECURITY`.
2. **AC-2 (Week boundaries):** Given a user's `profiles.timezone`, when the balance is computed, then it uses the same ISO Monday–Sunday week boundaries as the Weekly Workout Summary. A session counts in the week of its `performed_at` in that timezone.
3. **AC-3 (Counting):** Given the current week, when the balance is returned, then it reports the weekly sets of each of the seven strength groups, including groups with zero sets. Cardio entries and External Activities are never counted.
4. **AC-4 (Previous week):** Given the current week, when the balance is returned, then it also reports the weekly sets of each strength group for the previous week, so the client can show the change.
5. **AC-5 (Custom exercises):** Given a custom exercise, when its sets are counted, then they count under the muscle group currently set on that exercise.

### Experience

6. **AC-6 (Home card):** Given an onboarded user, when `Home` loads, then a `Muscle Balance` card shows the seven strength groups with their weekly sets and the change from the previous week. Groups with zero sets are visibly marked, not only by color, and readable by screen readers.
7. **AC-7 (Group detail):** Given the `Muscle Balance` card, when the user taps a group, then a list of the current week's sessions containing that group opens, with the sets per session. Tapping a session opens its detail.
8. **AC-8 (States):** Given the card, when data is loading or fails to load, then a loading state and a retryable error state are shown without affecting the other `Home` cards. A user with no strength sets this week sees all groups at zero and a `+ Log Workout` action.
9. **AC-9 (Freshness):** Given the user creates, edits, or deletes a session, when they return to `Home`, then the card reflects the change.

### Integration

10. **AC-10 (Contract and regression):** Given the completed story, when the checks mandated by the impacted areas run, then the OpenAPI export has no drift, `@elumia/api-client` builds, and API, RLS integration, and mobile tests pass. The Weekly Workout Summary card is unchanged.

## Out of Scope

- Secondary muscles per exercise, or splitting a group into finer muscles (for example, biceps and triceps).
- A body silhouette illustration; it needs new artwork and a design decision.
- Recommended weekly set ranges or warnings about over- or under-training.
- Weeks before the previous one, and multi-week charts — `US-0008`.
- Counting cardio, External Activities, or health archive data.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0004` (`Done`), ADR-0001, ADR-0002. Owner approval of a brief revision adding this scope.
- **Technical and security constraints:**
  - No new table, migration, or RLS policy is expected; if the design finds one necessary, it requires explicit human approval first.
  - Week boundaries reuse the existing Weekly Summary logic rather than a second implementation.
  - No new dependency is approved by this story.
  - The experience must work on iOS, Android, and Web and follow [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md).

## Open Points for Technical Design

- Whether the balance extends the existing `GET /v1/workouts/summary` response or uses a separate endpoint.
- Whether `full_body` is shown as its own group or its sets are also counted under every other group.
- The visual form of the card within the Observatory design system (bars, dot matrix, or table).

## Derived Tasks

- [ ] Pending decomposition after approval.

## Definition of Ready Checklist

- [ ] Product scope approved in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md).
- [ ] Testable acceptance criteria and explicit *Out of Scope* defined.
- [ ] Technical design approved, with the open points above resolved.
- [ ] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
