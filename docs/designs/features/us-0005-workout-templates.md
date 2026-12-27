# ProjectElumia US-0005 Technical Design: Workout Templates

> **Note (Partially Superseded):** Sections 4.1 and 4.5 describe the start of a template as a pre-filled logger. [US-0007](../../requirements/user-stories/US-0007-live-workout-session.md) replaces it: `templates/[id]/start` loads the template, then opens `workouts/live`, which keeps the workout when the user leaves the screen. Initial values, conversion rules, and API contracts are unchanged. The look and layout of the template screens, including `TemplateEditor.tsx`, are replaced by [US-0033](../../requirements/user-stories/US-0033-first-light-workouts.md). Data, validation, routes, and API contracts are unchanged.

- **Author:** Alessandro Petrini
- **Status:** Approved
- **Date:** 2026-12-16
- **Related Story:** [US-0005: Workout Templates](../../requirements/user-stories/US-0005-workout-templates.md)
- **Related Specs & ADRs:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.6), [US-0004 design](us-0004-workouts-core.md) (`Approved`), [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

---

## Overview

`US-0005` adds private, reusable workout templates. A template stores exercises and per-set targets, never a weight. Starting one opens the existing logger pre-filled, with weights suggested from the user's history, and persists nothing until the user saves.

The design adds two tables, one nullable column on `app.workout_sessions`, five API operations, and a set of screens in the existing `Workouts` stack. It adds no dependency and no infrastructure.

## The Problem

Today a user repeats a workout by duplicating a past session. That copies what was performed, not what is planned, and writes a session immediately. Four parts of the solution need care:

1. **Targets are not results.** A strength target can be a range (`8-12`), and a cardio target can be a distance without a duration. `app.workout_sets` cannot represent either.
2. **Suggested weights must match the right set**, including when an exercise appears more than once.
3. **Custom exercises gain a second kind of reference.** Deletion, modality changes, `is_in_use`, and account deletion all assume today that only sessions reference an exercise.
4. **Pre-filled values must survive unit conversion.** An untouched suggestion converted `kg -> lb -> kg` can change (`100` -> `220.5 lb` -> `100.02`) and produce a false personal record.

## Goals

- Satisfy `AC-1` to `AC-16` of `US-0005`.
- Enforce ownership in PostgreSQL as well as in the API, including for the session-to-template reference.
- Keep existing session, catalog, and `+ Log Workout` behavior unchanged.

## Non-Goals

Everything listed as *Out of Scope* in the story. In addition, this design does not show the origin template in the session UI, because no acceptance criterion asks for it.

## Approved Decisions

Approved by the user on 2026-12-16. `D1` and `D2` resolve the open points of the story.

| # | Question | Decision | Reason and consequence |
| :--- | :--- | :--- | :--- |
| **D1** | Does duplicating a session keep its origin template? (story open point) | **Yes** | The copy follows the same plan, so it counts as a use. The template moves to the top of the list as soon as the session is duplicated, because duplication persists immediately. Discarding the clone reverts this. |
| **D2** | How are weights matched when an exercise appears more than once? (story open point) | **By occurrence, then by set** (Section 2.4) | The second block of an exercise takes weights from its second block in the past session. Adding a set to the first block last time does not shift the second block's suggestions. |
| **D3** | What happens if the template is deleted, for example on another device, after `Start` and before `Save`? | **The session is saved without an origin** | Rejecting the save would cost the user a completed workout. The result equals deleting the template just after saving (`AC-14`). |
| **D4** | Schema and RLS changes (Section 1) | **Approved as specified** | Satisfies the human gate in [AGENTS.md](../../../AGENTS.md) for the changes in Section 1 only. |

## Architectural Decision Assessment (No New ADR Required)

- **ADR-0001:** the new tables stay in the PostgREST-excluded `app` schema, use `ENABLE` + `FORCE ROW LEVEL SECURITY`, and are reached only through the `authenticated` role inside a transaction. No role or extension is added.
- **ADR-0002:** the client uses Expo Router routes and the generated `@elumia/api-client`. No package or storage primitive is added.

## Critical User Journeys

| CUJ | Given | When | Then |
| :--- | :--- | :--- | :--- |
| **1. Create** | A signed-in user on `Templates` | They build a template and save | It appears in the list as never used. |
| **2. Save as template** | A saved session | They select `Save as template`, adjust, and save | A template exists with fixed targets. The session is unchanged. |
| **3. Start** | A template whose exercises were logged before | They select `Start`, enter repetitions, and save | A session linked to the template exists. Before `Save`, nothing was written. |
| **4. Manage** | An existing template | They edit, duplicate, or delete it | Past sessions keep their content. Deletion clears their origin. |
| **5. Protected exercise** | A custom exercise used only by a template | They try to delete it or change its modality | The app explains that a session or template uses it. |

---

## System Data Flow

```mermaid
sequenceDiagram
    participant U as User
    participant M as Mobile logger
    participant A as FastAPI
    participant D as PostgreSQL (RLS)
    U->>M: Start template
    M->>A: GET /v1/workout-templates/{id}
    A->>D: Template + sets, latest session per strength exercise
    A-->>M: Targets + suggested_weight_kg
    Note over M: Pre-filled form, nothing persisted
    U->>M: Enter reps, Save
    M->>A: POST /v1/workouts (template_id)
    A->>D: Lock template (KEY SHARE), insert session + sets
    A-->>M: 201 session detail
```

---

## 1. Database Layer (`supabase/`)

One additive, passwordless migration: `supabase/migrations/20261216000002_create_workout_templates.sql`. If a later migration is merged first, use the next free timestamp.

### 1.1 `app.workout_templates`

| Column | Type | Rules |
| :--- | :--- | :--- |
| `id` | `UUID` | Primary key, `DEFAULT gen_random_uuid()` |
| `user_id` | `UUID NOT NULL` | `REFERENCES auth.users(id) ON DELETE CASCADE` |
| `name` | `TEXT NOT NULL` | `CHECK (char_length(btrim(name)) BETWEEN 1 AND 80)` |
| `created_at`, `updated_at` | `TIMESTAMPTZ NOT NULL` | `DEFAULT now()`; `BEFORE UPDATE` trigger using `app.set_updated_at()` |

- `UNIQUE (id, user_id)` is the target of the composite foreign keys below.
- `CREATE UNIQUE INDEX workout_templates_user_name_uq ON app.workout_templates (user_id, lower(btrim(name)))` enforces name uniqueness and covers the RLS column.

### 1.2 `app.workout_template_sets`

```sql
CREATE TABLE app.workout_template_sets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    exercise_id UUID NOT NULL REFERENCES app.exercises(id) ON DELETE RESTRICT,
    entry_order INTEGER NOT NULL CHECK (entry_order BETWEEN 0 AND 199),
    set_number INTEGER NOT NULL CHECK (set_number BETWEEN 1 AND 100),
    modality TEXT NOT NULL,
    target_reps_min INTEGER CHECK (target_reps_min BETWEEN 1 AND 1000),
    target_reps_max INTEGER CHECK (target_reps_max BETWEEN 1 AND 1000),
    target_duration_seconds INTEGER CHECK (target_duration_seconds BETWEEN 1 AND 86400),
    target_distance_km NUMERIC(7, 3)
        CHECK (target_distance_km > 0 AND target_distance_km <= 1000),

    CONSTRAINT workout_template_sets_template_owner_fk
        FOREIGN KEY (template_id, user_id)
        REFERENCES app.workout_templates (id, user_id) ON DELETE CASCADE,
    CONSTRAINT workout_template_sets_position_uq
        UNIQUE (template_id, entry_order, set_number),
    CONSTRAINT workout_template_sets_targets_check CHECK (
        (modality = 'strength'
            AND target_reps_min IS NOT NULL
            AND (target_reps_max IS NULL OR target_reps_max > target_reps_min)
            AND target_duration_seconds IS NULL
            AND target_distance_km IS NULL)
        OR (modality = 'cardio'
            AND (target_duration_seconds IS NOT NULL OR target_distance_km IS NOT NULL)
            AND target_reps_min IS NULL
            AND target_reps_max IS NULL)
    )
);
```

- The final migration names every constraint, as `US-0004` does.
- A fixed target has exactly one stored form: `target_reps_max IS NULL`. The API converts `max = min` to `NULL`.
- Indexes: `(exercise_id)` for the `RESTRICT` check and `is_in_use`, and `(user_id)` for the account cascade. The position constraint already covers reads by template.

### 1.3 Origin reference on `app.workout_sessions`

```sql
ALTER TABLE app.workout_sessions
    ADD COLUMN template_id UUID,
    ADD CONSTRAINT workout_sessions_template_owner_fk
        FOREIGN KEY (template_id, user_id)
        REFERENCES app.workout_templates (id, user_id)
        ON DELETE SET NULL (template_id);

CREATE INDEX workout_sessions_template_performed_idx
    ON app.workout_sessions (template_id, performed_at DESC)
    WHERE template_id IS NOT NULL;
```

- Foreign key checks bypass RLS, so a simple reference would accept another user's template. The composite key makes a cross-owner reference impossible.
- `SET NULL (template_id)` clears only that column. Without the column list, PostgreSQL would also try to clear the `NOT NULL` `user_id`. The syntax requires PostgreSQL 15; the project runs 17.
- Clearing the reference fires the existing trigger, so `updated_at` changes on linked sessions when a template is deleted. No session content changes. This side effect is accepted.

### 1.4 RLS and privileges

Both tables: `REVOKE ALL` from `PUBLIC`, `anon`, `authenticated`, and `elumia_api`; then `ENABLE` and `FORCE ROW LEVEL SECURITY`.

| Table | Grants to `authenticated` | Policy condition |
| :--- | :--- | :--- |
| `app.workout_templates` | `SELECT, INSERT, UPDATE, DELETE` | `user_id = (SELECT auth.uid())` in `USING` and `WITH CHECK` |
| `app.workout_template_sets` | `SELECT, INSERT, DELETE` | Same ownership condition. `INSERT` also requires the exercise to be a catalog exercise or owned by the caller. |

- Template edits replace all sets, so `UPDATE` on `app.workout_template_sets` is neither granted nor given a policy.
- The exercise condition is the one introduced for sessions in `20261216000001_restrict_workout_sets_exercise_ownership.sql`. Without it, a row pointing at another user's exercise would block that user's account deletion.
- Policies on `app.workout_sessions` do not change; the composite foreign key covers the new column.

### 1.5 Account deletion

`app.cascade_delete_user_exercise_sets()` removes the sets that reference a custom exercise when its owner's account is deleted. Without a change, the new `RESTRICT` reference could block account deletion for a user with a template that uses a custom exercise.

The migration replaces the function body with `CREATE OR REPLACE FUNCTION`, adding the equivalent `DELETE FROM app.workout_template_sets` inside the same condition. It keeps `SECURITY DEFINER` and `SET search_path = ''`, and repeats the `REVOKE`.

### 1.6 Rollout and rollback

- **Rollout:** migration, then API, then client. The current API keeps working on the new schema.
- **Rollback:** restore the previous function body, drop `workout_sessions.template_id`, then drop `app.workout_template_sets` and `app.workout_templates`. This permanently deletes templates and origin references; sessions are unaffected.

---

## 2. Backend API (`apps/api/`)

### 2.1 Endpoints

New router `routers/workout_templates.py` and schemas `schemas/workout_templates.py`, using the existing authentication, error envelope, and transaction dependency.

| Method and path | `operation_id` | Success | Specific errors |
| :--- | :--- | :--- | :--- |
| `GET /v1/workout-templates` | `listWorkoutTemplates` | `200`, array | — |
| `POST /v1/workout-templates` | `createWorkoutTemplate` | `201`, detail | `409`, `422` |
| `GET /v1/workout-templates/{template_id}` | `getWorkoutTemplate` | `200`, detail | `404` |
| `PUT /v1/workout-templates/{template_id}` | `updateWorkoutTemplate` | `200`, detail | `404`, `409`, `422` |
| `DELETE /v1/workout-templates/{template_id}` | `deleteWorkoutTemplate` | `204` | `404` |

- The list is a plain array, like `listExercises`. A user has at most 50 templates, so it has no pagination.
- There is no duplicate endpoint: `AC-9` requires that nothing is persisted until the user saves.
- There is no start endpoint: starting is a read, and `getWorkoutTemplate` returns everything the logger needs.
- Templates are not nested under `/v1/workouts/`, where `{session_id}` would capture the path segment.

### 2.2 Request schemas

All models use `extra="forbid"` and the strict numeric types already used for sessions.

```text
WorkoutTemplateWriteRequest
  name: str                          # trimmed, 1..80, no control characters
  exercises: list[1..200]
    exercise_id: UUID
    sets: list[1..100]
      target_reps_min: int | null          # 1..1000
      target_reps_max: int | null          # 1..1000
      target_duration_seconds: int | null  # 1..86400
      target_distance_km: float | null     # 0..1000, 3 decimals, 0 -> null
```

- Order comes from array position. The server assigns `entry_order` and `set_number`, so a client cannot send gaps, duplicates, or two exercises in one block.
- A model validator limits the total to 200 sets, reusing `MAX_WORKOUT_SETS_PER_SESSION`.
- A set must have either repetition targets or cardio targets, not both. A maximum without a minimum, or lower than the minimum, is rejected.
- Target fields are then checked against the stored exercise modality, with `422` and a `loc` such as `["body", "exercises", 0, "sets", 2]`.

### 2.3 Response schemas

```text
WorkoutTemplateDetailResponse
  id, name, created_at, updated_at
  exercises[]: exercise_id, exercise_slug, exercise_name, modality,
               muscle_group, equipment
    sets[]: the four target fields, suggested_weight_kg: float | null

WorkoutTemplateSummaryResponse
  id, name, set_count, last_used_at: datetime | null, created_at, updated_at
  exercises[]: the same exercise fields, set_count
```

- `suggested_weight_kg` is derived on read, like `is_pr` on session sets. It is always `null` for cardio and is never stored or accepted as input.
- `last_used_at` is the latest `performed_at` among sessions linked to the template. It is derived, so editing or deleting a session corrects it.
- List order: `last_used_at DESC NULLS LAST, created_at DESC, id DESC`.

### 2.4 Suggested weights (`AC-12`)

For each strength exercise in the template, find the caller's most recent session that contains it:

```sql
WITH latest AS (
    SELECT DISTINCT ON (ws.exercise_id) ws.exercise_id, s.id AS session_id
    FROM app.workout_sets ws
    JOIN app.workout_sessions s ON s.id = ws.session_id AND s.user_id = ws.user_id
    WHERE ws.exercise_id = ANY(%s)
    ORDER BY ws.exercise_id, s.performed_at DESC, s.id DESC
)
SELECT ws.exercise_id, ws.entry_order, ws.weight_kg
FROM latest l
JOIN app.workout_sets ws
  ON ws.session_id = l.session_id AND ws.exercise_id = l.exercise_id
ORDER BY ws.exercise_id, ws.entry_order, ws.set_number, ws.id
```

Then match in Python. An *occurrence* is one block of the exercise, in `entry_order`:

1. Template occurrence `n` uses session occurrence `n`. Set `i` takes the weight of set `i`.
2. If that occurrence has fewer sets, the extra sets take the weight of its last set.
3. If the session has fewer occurrences, all sets of the extra template occurrences take the weight of the last set of the exercise in that session.

Example for a template with the same exercise twice, and a last session with the same two blocks plus one added set:

| | Block 1 | Block 2 |
| :--- | :--- | :--- |
| Last session | `100, 100, 100, 105` | `80, 80` |
| Template sets | 3 | 3 |
| Suggestion | `100, 100, 100` | `80, 80, 80` |

A matched set without a weight gives no suggestion. The API does not search older sessions, because `AC-12` refers to the most recent one only.

### 2.5 Template writes

- **Exercise checks:** `_resolve_and_validate_sets` in `routers/workouts.py` already resolves visible exercises and locks custom ones with `FOR KEY SHARE`. Extract that part into `routers/exercise_references.py` and use it from both routers. Session behavior and error payloads stay the same.
- **Limit of 50:** before counting, `POST` takes a transaction-scoped advisory lock keyed on the user (`pg_advisory_xact_lock`). Two concurrent requests therefore cannot both create the 50th template. The limit lives in the API, the only client path to the `app` schema.
- **Duplicate name:** the unique index is authoritative. `UniqueViolation` becomes `409 conflict` with the message "A template with this name already exists."
- **Update:** lock the template with `FOR UPDATE`, update the name, delete the sets, and insert the new ones in one transaction. Concurrent edits are last-write-wins, as for sessions.

### 2.6 Changes to sessions

- **Create:** a new `WorkoutSessionCreateRequest` extends `WorkoutSessionWriteRequest` with `template_id: UUID | None = None`. `PUT` keeps the current model, so an edit cannot set or clear the origin, and the update statement does not touch the column.
- **Resolving the origin (`D3`):** `POST` runs `SELECT id FROM app.workout_templates WHERE id = %s FOR KEY SHARE`. If no row is returned, the session is saved with `template_id = NULL`. A template owned by another user gives the same result, so its existence is not revealed.
- **Duplicate (`D1`):** copies the origin. The template row is locked with `FOR KEY SHARE` *before* the source session is locked. Template deletion takes its locks in that order too (template, then linked sessions), so the opposite order could deadlock. If the template no longer exists, the copy has no origin.
- **Response:** `WorkoutSessionDetailResponse` gains `template_id: UUID | null`. Summary responses do not change.

### 2.7 Changes to exercises (`AC-15`)

- The two `is_in_use` projections (list and update) and the check before a modality change also consider `app.workout_template_sets`.
- Deletion needs no new check: the `RESTRICT` reference raises the `ForeignKeyViolation` that is already mapped to `409`.
- Both conflict messages mention sessions and templates.

---

## 3. Shared Client (`packages/api-client/`)

Export OpenAPI, regenerate, and build, as described in the [package contract](../../../packages/api-client/README.md). All session changes are additive.

---

## 4. Mobile and Web Client (`apps/mobile/`)

### 4.1 Routes

| Route under `(app)/workouts/` | Purpose | Dock |
| :--- | :--- | :--- |
| `index` with `?view=history` or `?view=templates` | `History \| Templates` selector; `history` is the default | Visible |
| `templates/new` with optional `?from_session=` or `?from_template=` | Create, save as template, duplicate | Hidden |
| `templates/[id]/index` | Template detail | Hidden |
| `templates/[id]/edit` | Edit a template | Hidden |
| `templates/[id]/start` | Pre-filled logger | Hidden |

- **Start has its own route** so that `workouts/new` never carries a template. `+ Log Workout` cannot reopen a pre-filled logger (`AC-16`).
- **The selected view is a route parameter**, not local state. The index screen stays mounted under other screens, so `openHistory` and the session detail's back action must pass `view=history` explicitly; otherwise `History` on `Home` could open `Templates`.
- **`openHistory` needs one more step.** With a dismissible screen above the index, `navigate` pushes a second index and `dismissAll()` then returns to the original one, which keeps its old `view`. After `dismissAll()`, call `navigate` with `view=history` again to update the original index. This follows from the router source and must be confirmed by the real-router test in Section 6.
- `PrecisionDock` hides on the `edit` and `start` leaves in addition to `new` and `[id]`. In `open-history.ts`, only `templates/[id]/index` joins the screens that can be dismissed; the editor and the pre-filled logger count as drafts.

### 4.2 Workouts index

- Move the current History body, unchanged, into `features/workouts/HistoryPanel.tsx`. `index.tsx` keeps the header and the selector and renders one panel.
- `features/workouts/TemplatesPanel.tsx` reloads on focus. Each card shows the name, exercises with thumbnails, set count, and last use (or `Never used`). The card body opens the detail, and `Start` is the primary action.
- A secondary `+ New Template` button sits at the top of the panel and in the empty state. The panel has a loading state and a retryable error state.

### 4.3 Template editor

- `features/workouts/TemplateEditor.tsx` is separate from `WorkoutEditor`, which has date, duration, notes, weight, RPE, and result validation that do not apply to targets.
- Extract the exercise card (header, reorder and remove controls, thumbnail) and the numeric cell from `WorkoutEditor` into shared components. Test IDs and session behavior stay the same.
- Strength columns are `REPS` and `MAX` (optional). Cardio columns are duration and distance. `+ Add Set` copies the previous set.
- Client validation mirrors Section 2.2, including 100 sets per exercise and 200 in total. Server and network errors appear in the existing `ErrorBanner` and preserve the form.
- Unsaved changes are protected by the same discard confirmation as the logger, including Android hardware back.

| Entry | Source | Proposed name |
| :--- | :--- | :--- |
| New | Empty form | Empty |
| `from_session` | `getWorkout`: repetitions become a fixed target; duration and distance are copied | Session title, cut to 80 characters and trimmed |
| `from_template` | `getWorkoutTemplate`: all targets | First free name among `<name> (copy)`, `<name> (copy 2)`, ... |

The free name is chosen on the client from `listWorkoutTemplates`, comparing names without case. The original name is shortened so that the suffix fits in 80 characters. If another device takes the name first, the save returns `409` and the form is preserved.

After creation, the editor is replaced by the new template's detail. After an edit, the user returns to the detail, which reloads on focus. After deletion, the app returns to `Templates`.

### 4.4 Detail actions

- **Template detail:** exercises and targets, a sticky footer with `Start` (primary), `Edit`, and `Duplicate`, and `Delete` in the top bar with a confirmation.
- **Session detail:** a secondary `Save as template` button under the summary card, in read mode only.

### 4.5 Starting a session

Move the body of `workouts/new.tsx` into `features/workouts/WorkoutLogger.tsx`. The `new` route renders it empty. The `start` route loads the template, with loading, retry, and not-found states, and then passes it in. `WorkoutEditor` receives an optional template from which it builds its initial rows.

| Field | Initial value |
| :--- | :--- |
| Title | Template name |
| Repetitions | Empty. The placeholder shows `5` or `8-12`, and the accessibility label includes the target. |
| Weight | `suggested_weight_kg` in the user's unit, or empty |
| Duration, distance | Target value, or empty |

- **Required fields (`AC-11`):** existing validation already blocks an empty repetition or duration field with an inline error.
- **No conversion drift:** each row keeps the original `kg` or `km` value next to its initial text, and an untouched field sends the original. `WorkoutEditor` does this today only in edit mode; the condition becomes "the row has an original value". The template editor applies the same rule to distances.
- **Missing weight (`AC-13`):** in this flow only, a strength set whose weight is empty or zero shows `Weight not entered` under the row, in the `warn` color, when the equipment is neither `bodyweight` nor `none`. The text is exposed to screen readers and does not block saving. It also applies to exercises added after starting.
- **Leaving:** the pre-filled form counts as unchanged, so leaving it untouched needs no confirmation.
- **Saving:** sends `template_id` and then follows the existing path to the session detail.

### 4.6 Catalog copy

Two messages in `exercises.tsx` change:

- Catalog row: "In use by a workout session or template: modality and delete are locked."
- Edit form: "Modality is locked: this exercise is used by a workout session or template."

---

## 5. Alternatives Considered

| Alternative | Reason for rejection |
| :--- | :--- |
| Store templates as sessions with a flag | Every history, record, and summary query would need to exclude them, and targets do not fit the set constraints. |
| Store exercises and sets as `JSONB` | Loses the exercise foreign key that protects custom exercises (`AC-15`) and the per-field constraints. |
| Third table for template exercises | An exercise block has no data of its own; `entry_order` is enough, as for sessions. |
| Match weights by a flat set index across the session | Simpler, but an extra set in the first block shifts every later suggestion for that exercise. |
| Compute suggestions on the client | Needs a history search across pages for every exercise. |
| Store `last_used_at` on the template | Becomes wrong when a linked session is edited or deleted. |
| Return `422` when the origin template is gone | Blocks saving a workout the user has already done. |

---

## 6. Verification Plan

Run every check required by the impacted areas and [DEFINITION_OF_DONE.md](../../delivery/DEFINITION_OF_DONE.md). `pgTAP` is not configured, so database behavior is tested through `apps/api/tests/test_rls_integration.py`, which needs the local Supabase stack.

| Area | Cases to cover | Criteria |
| :--- | :--- | :--- |
| **RLS integration** | Isolation on both tables; rejection of another user's exercise and of a cross-owner origin; no access without `SET LOCAL ROLE`; constraint failures | `AC-1`–`AC-5` |
| **RLS integration** | Template deletion clears the origin and leaves the session's sets unchanged; account deletion with a custom exercise used by both a template and a linked session | `AC-14` |
| **RLS integration** | Concurrent creation at the limit; template creation concurrent with deletion of its custom exercise; session duplication concurrent with template deletion | `AC-5`, `AC-15`, `D1` |
| **API** | CRUD, validation, duplicate name, `max = min`, zero distance, list order, `404` for another user's template | `AC-1`–`AC-5`, `AC-8` |
| **API** | Suggestions: no history, fewer and more sets, repeated exercise, missing weight, latest session from another origin | `AC-12`, `D2` |
| **API** | Session created with a valid, deleted, and foreign origin; `PUT` rejects `template_id` and keeps the origin; `is_in_use` from a template only | `AC-14`, `AC-15`, `D3` |
| **Mobile** | Editor, save as template, duplicate name, error preservation, discard guard | `AC-6`, `AC-7`, `AC-9` |
| **Mobile** | Start sends no write; target hints; missing-weight warning; untouched imperial suggestion sends the original `kg` value | `AC-10`–`AC-13` |
| **Mobile** | `History` from `Home` while `Templates` is selected, alone and with a template detail, session detail, or catalog above it, asserting the index's `view` with the real router as in `history-navigation.test.tsx`; `+ Log Workout` stays empty; existing session tests pass, changing only the assertions on the `/(app)/workouts` URL | `AC-8`, `AC-16` |
| **Contract** | OpenAPI drift check and client build | `AC-16` |

Manual check on Web and one native platform: CUJs 1 to 5, in metric and imperial units.

## 7. Delivery Order

Expected task sequence, each step depending on the previous one:

1. Migration and RLS tests (`Mandatory Deep` review).
2. Template endpoints, and session and exercise changes.
3. OpenAPI export and client build.
4. Mobile: index selector, template editor, list, and detail.
5. Mobile: pre-filled logger and `Save as template`.
6. `README.md` contracts and `docs/INDEX.md`.
