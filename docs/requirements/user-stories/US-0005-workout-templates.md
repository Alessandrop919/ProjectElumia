# US-0005: Workout Templates

> **Note (Partially Superseded):** The look and layout of the `Workouts` screens described here are replaced by [US-0033](US-0033-first-light-workouts.md). Data, rules, routes, and endpoints are unchanged.

> **Note (Partially Superseded):** Starting a template opens the live workout of [US-0007](US-0007-live-workout-session.md) instead of the logger form. In AC-10 and AC-11, `Save` is replaced by `Finish`, which saves only completed sets, and an empty repetition or duration field blocks completing the set. Hints, suggested weights, and the missing-weight warning are unchanged.

- **ID:** `US-0005`
- **Tracking Issue:** `#49`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `High`
- **Impacted Areas:** `supabase, api, api-client, mobile, docs`
- **Origin / Product Vision:** [docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 1 (Phase 5) and Section 3.6 (*Workout Templates*)
- **Related Designs / ADRs:** [us-0005-workout-templates.md](../../designs/features/us-0005-workout-templates.md) (`Approved`); [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md) (`Approved`), [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

## Statement

**As an** authenticated ProjectElumia user who trains with recurring routines
**I want** to save workout templates and start them as pre-filled sessions
**So that** I can log workouts faster and follow consistent targets

## Context

`US-0004` lets users repeat a workout only by duplicating a past session, which copies what was performed rather than what is planned. This story adds reusable, private templates that hold exercises and per-set targets. Templates never store a weight: the weight is suggested from the user's history when a template is started, so it does not go stale as the user progresses.

**Terms**

- **Template:** a named, ordered list of exercises with per-set targets, owned by one user.
- **Target:** the planned value of a set. Strength sets target repetitions, either fixed (`5`) or a range (`8-12`). Cardio sets target a single duration, a single distance, or both.
- **Origin template:** the template a session was started from.

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

### Data and rules

1. **AC-1 (Isolation):** Given two authenticated users, when either one lists, reads, updates, deletes, or starts templates, then only their own templates are accessible, enforced both by the API and by PostgreSQL `FORCE ROW LEVEL SECURITY`. Another user's template behaves as nonexistent (`404 not_found`).
2. **AC-2 (Content):** Given a template, when it is saved, then it stores its name, ordered exercises, and ordered sets with targets, and stores no weight, RPE, or notes. Standard catalog exercises and the owner's custom exercises are accepted; other users' custom exercises are rejected.
3. **AC-3 (Strength targets):** Given a strength set, when its target is saved, then a minimum of `1..1000` repetitions is required and a maximum is optional. An omitted maximum, or one equal to the minimum, means a fixed target. A maximum lower than the minimum is rejected with `422 validation_error`.
4. **AC-4 (Cardio targets):** Given a cardio set, when its target is saved, then at least one of duration and distance is required, each as a single value within the limits that apply to session sets. Distance is stored in kilometers and displayed according to `profiles.unit_system`.
5. **AC-5 (Names and limits):** Given a template write, when it is validated, then:
   - the trimmed name has `1..80` characters and is unique per user, ignoring case (`409 conflict` on a duplicate);
   - the template has at least one exercise with at least one set, and no more sets than a session allows (200);
   - creating a 51st template for the same user is rejected with `409 conflict`.

### Creating and managing

6. **AC-6 (Create and edit):** Given the template editor, when the user creates or edits a template, then they can add, remove, and order exercises and sets. A newly added set copies the target of the previous set of the same exercise. Validation and network errors preserve the entered data.
7. **AC-7 (Save as template):** Given an existing session, when the user selects `Save as template`, then the template editor opens with the session's exercises, order, and sets, using each set's performed repetitions, duration, and distance as fixed targets. The session title is the proposed name, shortened to 80 characters if needed. Weight, RPE, notes, and date are not copied. Nothing is persisted until the user saves, and the source session is unchanged.
8. **AC-8 (Templates list):** Given the `Workouts` tab, when the user selects `Templates` in the `History | Templates` selector, then their templates are listed with name, exercises, set count, last use, and a primary `Start` action. The most recently used templates come first, followed by never-used templates. Loading, empty, and retryable error states are provided.
9. **AC-9 (Template detail):** Given a template in the list, when the user taps its card, then its detail shows every exercise and target and offers `Start`, `Edit`, `Duplicate`, and `Delete`. `Duplicate` opens the editor pre-filled with an available name and persists nothing until saved. `Delete` requires explicit confirmation.

### Starting a session

10. **AC-10 (Start without persisting):** Given a template, when the user starts it, then the workout logger opens pre-filled with the template name as title and its exercises and sets. No session exists, and history, personal records, and the weekly summary are unchanged, until the user selects `Save`.
11. **AC-11 (Repetitions and cardio values on start):** Given a started template, when the logger opens, then strength repetition fields are empty and show the target (`5` or `8-12`) as a hint, and saving with an empty repetition field is blocked with an inline error. Cardio targets are pre-filled as editable values; a duration without a target stays empty and is required to save.
12. **AC-12 (Suggested weight):** Given a strength exercise that the user has logged before, when a template containing it is started, then each set is pre-filled with the weight of the matching set in the user's most recent session containing that exercise, regardless of that session's origin. Sets beyond those available use the weight of the last available set.
13. **AC-13 (Missing weight):** Given a strength exercise whose equipment is neither `bodyweight` nor `none`, when a set in a session started from a template has no weight, then the logger shows a visible, accessible "weight not entered" warning that does not block saving.

### Link between templates and sessions

14. **AC-14 (Independent copy):** Given a session saved from a template, when the template is later edited or deleted, then the session content is unchanged. The session keeps an optional reference to its origin template, which is cleared when that template is deleted. Editing a session never changes its origin template.
15. **AC-15 (Exercise protection):** Given a custom exercise used by a template, when the user tries to delete it or change its modality, then the request is rejected with `409 conflict`, the exercise is reported as in use, and the app explains that a template or session uses it.

### Integration

16. **AC-16 (Contract and regression):** Given the completed story, when the checks mandated by the impacted areas run, then the OpenAPI export has no drift, `@elumia/api-client` builds, and API, RLS integration, and mobile tests pass. `+ Log Workout` still opens an empty logger, and existing session create, edit, and duplicate flows still work.

## Out of Scope

- Predefined templates supplied by Elumia.
- Folders, multi-week programs, and assigning templates to days — future idea `US-0013`, not approved.
- Prompting to update the template when a workout ends — to be evaluated in `US-0007`.
- Live workout session and rest timer — `US-0007`.
- Multi-session trend charts — `US-0008`.
- Automatic progression suggestions, such as increasing weight at the top of a repetition range.
- Sharing templates between users.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0004` (`Done`), ADR-0001, ADR-0002.
- **Technical and security constraints:**
  - New tables and RLS policies, and the new origin reference on sessions, require explicit human approval before any migration is written.
  - All payloads are validated at the API and database boundaries; a session may reference only a template owned by the same user.
  - No new dependency is approved by this story.
  - The experience must work on iOS, Android, and Web and follow [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md).

## Open Points for Technical Design

Both resolved in the approved [technical design](../../designs/features/us-0005-workout-templates.md):

- Whether duplicating a session started from a template keeps the origin reference: **yes** (`D1`).
- How suggested weights are matched when the same exercise appears more than once in a template or session: **by occurrence, then by set** (`D2`).

## Derived Tasks

- [x] [`TASK-0030`](../../delivery/tasks/archive/US-0005/TASK-0030-supabase-workout-templates-schema-rls.md) (`#50`) — Create app.workout_templates & app.workout_template_sets, Session Origin Reference, FORCE RLS & Integration Tests (`supabase`)
- [x] [`TASK-0031`](../../delivery/tasks/archive/US-0005/TASK-0031-api-workout-templates-crud-suggested-weights.md) (`#51`) — FastAPI /v1/workout-templates CRUD, Suggested Weights, Template Limit & Tests (`apps/api`)
- [x] [`TASK-0032`](../../delivery/tasks/archive/US-0005/TASK-0032-api-session-origin-and-exercise-usage.md) (`#52`) — FastAPI Session Origin Template, Duplicate Origin Copy & Template-Aware Exercise Usage (`apps/api`)
- [x] [`TASK-0033`](../../delivery/tasks/archive/US-0005/TASK-0033-api-client-workout-templates-openapi-codegen.md) (`#53`) — Export Updated OpenAPI 3.1 Schema and Regenerate/Build @elumia/api-client for Workout Templates (`packages/api-client`)
- [x] [`TASK-0034`](../../delivery/tasks/archive/US-0005/TASK-0034-mobile-extract-shared-editor-components.md) (`#54`) — Extract Shared Exercise Card and Numeric Cell from WorkoutEditor (No Behavior Change) (`apps/mobile`)
- [x] [`TASK-0035`](../../delivery/tasks/archive/US-0005/TASK-0035-mobile-template-editor-and-detail.md) (`#55`) — Mobile Template Editor (New, Edit, Duplicate) and Template Detail with Delete (`apps/mobile`)
- [x] [`TASK-0036`](../../delivery/tasks/archive/US-0005/TASK-0036-mobile-templates-list-and-history-navigation.md) (`#56`) — Mobile History | Templates Selector, Templates List, History Navigation & Catalog Copy (`apps/mobile`)
- [x] [`TASK-0037`](../../delivery/tasks/archive/US-0005/TASK-0037-mobile-start-template-prefilled-logger.md) (`#57`) — Mobile Start Template: Pre-filled Logger, Target Hints, Suggested Weights & Missing-Weight Warning (`apps/mobile`)
- [x] [`TASK-0038`](../../delivery/tasks/archive/US-0005/TASK-0038-mobile-save-session-as-template.md) (`#58`) — Mobile Save as Template from an Existing Session (`apps/mobile`)
- [x] [`TASK-0039`](../../delivery/tasks/archive/US-0005/TASK-0039-egm-readme-contracts-docs-sync-us-0005.md) (`#59`) — Sync EGM README.md Contracts & docs/INDEX.md for US-0005 (`docs`)

## Definition of Ready Checklist

- [x] Product scope approved in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.6).
- [x] Testable acceptance criteria and explicit *Out of Scope* defined.
- [x] Technical design approved, including schema and RLS changes, with the open points above resolved.
- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
