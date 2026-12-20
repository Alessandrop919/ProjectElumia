# US-0023: Workout History Filters & Search

- **ID:** `US-0023`
- **Tracking Issue:** `pending`
- **Status:** `Draft` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `Medium`
- **Impacted Areas:** `api, api-client, mobile, docs`
- **Origin / Product Vision:** [docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — not yet in the brief; proposed extension of Sections 3.5 (*Workouts Core*, history), 3.6 (*Workout Templates*), and 3.7 (*External Activities*). Requires an owner-approved revision of the brief before this story can become `Ready`.
- **Related Designs / ADRs:** [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md) (`Approved`), [us-0005-workout-templates.md](../../designs/features/us-0005-workout-templates.md) (`Approved`), [us-0014-samsung-health-export-import.md](../../designs/features/us-0014-samsung-health-export-import.md) (`Approved`), [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), [ADR-0003](../../architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md) (`Accepted`)

## Statement

**As an** authenticated ProjectElumia user with a long workout history
**I want** to filter and search my `Workouts` history
**So that** I can quickly find specific sessions instead of scrolling through every entry

## Context

The `Workouts` history lists Elumia sessions and read-only External Activities together, newest first, through the paginated activity history. Once a Samsung Health export is imported, this list can hold years of entries. This story adds server-side filters and a title search to that list, without changing its content or order.

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

### Data and rules

1. **AC-1 (Isolation):** Given two authenticated users, when either filters or searches their history, then only their own sessions and External Activities are returned, enforced by the API and by PostgreSQL `FORCE ROW LEVEL SECURITY`. A filter naming another user's custom exercise or template returns no entries and reveals nothing about it.
2. **AC-2 (Source filter):** Given the source filter set to `All`, `Elumia`, or `Samsung Health`, when the history is requested, then only entries of that source are returned.
3. **AC-3 (Modality filter):** Given the modality filter set to `Strength` or `Cardio`, when the history is requested, then only Elumia sessions containing at least one exercise of that modality are returned. External Activities are excluded while a modality filter is active.
4. **AC-4 (Exercise filter):** Given an exercise filter, when the history is requested, then only Elumia sessions containing that exercise are returned.
5. **AC-5 (Template filter):** Given a template filter, when the history is requested, then only Elumia sessions whose origin template is that template are returned.
6. **AC-6 (Date range):** Given a start date, an end date, or both, interpreted as calendar days in `profiles.timezone`, when the history is requested, then only entries whose start falls in the inclusive range are returned. An end date before the start date is rejected with `422 validation_error`.
7. **AC-7 (Title search):** Given a search text of `1..80` characters after trimming, when the history is requested, then only entries whose title contains that text, ignoring case and accents, are returned. Input is treated as plain text, never as a pattern or query syntax.
8. **AC-8 (Combination and order):** Given several filters, when the history is requested, then they combine with AND, the order stays newest first, and pagination uses the same `limit`/`offset` limits as today.

### Experience

9. **AC-9 (Controls):** Given the `History` view of the `Workouts` tab, when the user opens the filter controls, then they can set every filter from AC-2 to AC-7, see the number of active filters, and clear all filters with one action. Exercise and template filters offer only the user's own templates and the exercises they can see.
10. **AC-10 (States):** Given active filters, when no entry matches, then an empty state explains that no session matches and offers to clear the filters. Loading and retryable error states preserve the selected filters.
11. **AC-11 (Persistence):** Given filters set by the user, when they open a session and return to the history, then the filters and scroll position are kept. Filters are reset when the app is restarted.
12. **AC-12 (Accessibility):** Given the filter controls, when used with a screen reader, then every control has an accessible label and announces its selected value.

### Integration

13. **AC-13 (Contract and regression):** Given the completed story, when the checks mandated by the impacted areas run, then the OpenAPI export has no drift, `@elumia/api-client` builds, and API, RLS integration, and mobile tests pass. With no filter, the history returns exactly the same entries and order as before.

## Out of Scope

- Searching session notes, exercise names, or archived health payloads.
- Saved filter presets, and filters kept across app restarts.
- Sorting other than newest first.
- Filters on the `Templates` list.
- Offline filtering of cached data.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0004`, `US-0005`, `US-0014` (`Done`), ADR-0001, ADR-0003. Owner approval of a brief revision adding this scope.
- **Technical and security constraints:**
  - Every filter and the search text are validated at the API boundary and passed to SQL only as bound parameters.
  - A new database index for search or filtering is a schema change and requires explicit human approval before any migration is written.
  - Accent-insensitive search must not add a database extension without human approval; the design states how it is achieved.
  - No new dependency is approved by this story.
  - The experience must work on iOS, Android, and Web and follow [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md).

## Open Points for Technical Design

- Whether filters extend `GET /v1/activity-history` or `GET /v1/workouts` keeps its own filters too.
- How accent-insensitive matching is implemented without a new extension, or whether the owner approves `unaccent`.
- Whether External Activities can be filtered by their normalized activity type in this story.

## Derived Tasks

- [ ] Pending decomposition after approval.

## Definition of Ready Checklist

- [ ] Product scope approved in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md).
- [ ] Testable acceptance criteria and explicit *Out of Scope* defined.
- [ ] Technical design approved, with the open points above resolved.
- [ ] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
