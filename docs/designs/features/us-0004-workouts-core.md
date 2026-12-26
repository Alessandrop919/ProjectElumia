# ProjectElumia US-0004 Technical Design: Workouts Core

> **Note (Partially Superseded):** The Observatory look, layout, and `ConstellationChart` of the mobile screens are replaced by [US-0033](../../requirements/user-stories/US-0033-first-light-workouts.md). Schema, `FORCE RLS`, personal record rules, routes, and API contracts are unchanged.

- **Author:** Alessandro Petrini
- **Status:** Approved
- **Date:** 2026-12-13
- **Related Story:** [US-0004: Workouts Core — Hybrid Sessions, Exercise Catalog, PR Badges & Weekly Home Summary](../../requirements/user-stories/US-0004-workouts-core.md)
- **Related Specs & ADRs:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.5), [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

---

## Overview

This document specifies the end-to-end architecture for **`US-0004` — Workouts Core**, the first product domain vertical slice of ProjectElumia (**Personal Performance & Habits Observatory**). It spans PostgreSQL 17 (`supabase/`), FastAPI (`apps/api/`), the generated TypeScript API client (`packages/api-client/`), and the cross-platform Expo/React Native client (`apps/mobile/` for iOS, Android, and Web) with **zero new runtime or development dependencies** and **zero new architectural infrastructure**.

## The Problem

Following `US-0001`–`US-0003`, ProjectElumia has a hardened authentication/RLS plane, synced Space Theme personalization, and the Observatory Design System, but `Home` still displays a placeholder "Workspace ready" card (and temporary `US-0003` UI specimen cards) with no domain data. Introducing Workouts Core requires solving five engineering challenges cleanly:

1. **Hybrid modality data modeling:** Strength sets (`reps`, canonical `weight_kg`, optional `rpe`) and cardio entries (`duration_seconds`, optional canonical `distance_km`, optional `rpe`) must coexist cleanly inside the same workout session without nullable-column chaos or invalid cross-modality records.
2. **Global read-only catalog + isolated user custom exercises under `FORCE RLS`:** All authenticated users must read ~40–50 standard exercises while never being able to modify/delete global rows or access another user's custom exercises—without introducing a permissive `USING (true)` policy or bypassing `elumia_api` (`NOBYPASSRLS`).
3. **Always-accurate `[pr: ★]` personal records without denormalization drift:** Users can edit or delete past workout sessions; storing a static `is_pr` boolean column would go stale immediately.
4. **Canonical storage vs. user-preferred units (`profiles.unit_system`) and timezone-aware weekly telemetry (`profiles.timezone`):** Switching `unit_system` between `metric` and `imperial` must re-render all historical metrics losslessly, and weekly summaries/streaks must align to the user's local ISO week.
5. **Extensible Precision Dock routing:** Adding the `Workouts` tab and its nested create/detail/exercise routes must preserve the Style A Precision Dock across native mobile and wide Web viewports while keeping the 4th tab slot (`Habits`) reserved for `US-0006`.

## Goals

- **PostgreSQL `app.*` schema & `FORCE RLS` (`AC-1`):** Create `app.exercises`, `app.workout_sessions`, and `app.workout_sets` with `ENABLE` + `FORCE ROW LEVEL SECURITY`, `ON DELETE CASCADE` to `auth.users(id)`, modality `CHECK` constraints, and an idempotent seed migration of 45 standard exercises.
- **FastAPI CRUD, Duplication, PR★ & Summary API (`AC-2`–`AC-4`):** Expose `/v1/exercises`, `/v1/workouts`, `/v1/workouts/{session_id}/duplicate`, and `/v1/workouts/summary` with strict Pydantic validation (`extra="forbid"`), transaction-scoped `SET LOCAL ROLE authenticated`, derived PR★ computation, and timezone-aware weekly rollups.
- **OpenAPI 3.1 contract & CORS (`AC-5`):** Enable `POST`/`DELETE` in `CORSMiddleware`, export `openapi.json`, and regenerate/build `@elumia/api-client` with zero manual DTOs.
- **Cross-platform Observatory UI, Constellation Map & Unit Conversion (`AC-6`–`AC-7`):** Add the `Workouts` tab (`Home · Workouts · Profile`), implement hybrid session logging/editing/duplication, normalized intra-session `ConstellationChart` (`Set 1 → Set N`), full per-exercise History card tables with single-frame movement artwork (one shared placeholder for the 45 standard slugs, per-exercise assets deferred to `TASK-0029`, + Observatory SVG custom fallback), custom exercise management with lossless `kg↔lb` / `km↔mi` conversion, `brandAmber` `[pr: ★]` badges, and the live `Home` Weekly Workout Summary card with clickable `LAST` session navigation.

## Non-Goals

- Multi-session/interval Observatory SVG visualizations (`Signal Waveform`, `Step Telemetry Trace`, `Dot-Matrix Spectrogram`, `Orbital Goal Rings`) — deferred to `US-0005` / `US-0006` / Future. (Intra-session `Constellation Workout Map` is delivered in `US-0004` using existing `react-native-svg`.)
- Reusable workout templates/routines and live workout/rest timers — deferred to `US-0005`.
- Daily Habits module and `Habits` tab — deferred to `US-0006`.
- Offline write queues, Redis, background workers, or new third-party dependencies.

## Architectural Decision Assessment (No `ADR-0003` Required)

`US-0004` fits completely within [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) and [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md):

- **`ADR-0001` (Backend & Data Plane):** All new tables reside in the PostgREST-excluded `app` schema, enforce `ENABLE` + `FORCE ROW LEVEL SECURITY` via `elumia_api` (`NOINHERIT NOBYPASSRLS`) and `SET LOCAL ROLE authenticated`, reuse `app.set_updated_at()`, and require no new database roles, extensions, or background jobs.
- **`ADR-0002` (Client & Contract Plane):** Uses Expo Router nested routes inside `(app)/`, consumes `@elumia/api-client` generated from FastAPI's OpenAPI 3.1 spec, and adds zero new packages or storage primitives.

---

## System Architecture & Data Flow

```mermaid
flowchart LR
    subgraph Mobile["apps/mobile (iOS, Android, Web SPA)"]
        Dock["(app)/_layout.tsx\nPrecision Dock: Home · Workouts · Profile"]
        Home["(app)/home.tsx\nWeekly Summary Card + '+ Log Workout'"]
        Workouts["(app)/workouts/*\nHistory · New · Detail/Edit · Exercises"]
        Units["features/workouts/units.ts\nkg↔lb · km↔mi · mm:ss (profiles.unit_system)"]
        Client["@elumia/api-client\nGenerated OpenAPI 3.1 SDK"]
    end

    subgraph API["apps/api (FastAPI + psycopg_pool)"]
        Auth["ES256 JWKS Verification\nget_current_user"]
        ExRouter["routers/exercises.py\nGET/POST/PUT/DELETE /v1/exercises"]
        WkRouter["routers/workouts.py\nCRUD + /duplicate + /summary\nDerived PR★ & ISO-Week Streak"]
    end

    subgraph DB["supabase/ (PostgreSQL 17 · app schema)"]
        Exercises["app.exercises\n45 Global (user_id IS NULL)\n+ User Custom (FORCE RLS)"]
        Sessions["app.workout_sessions\nUser-owned headers (FORCE RLS)"]
        Sets["app.workout_sets\nHybrid strength/cardio rows (FORCE RLS)"]
    end

    Dock --> Home
    Dock --> Workouts
    Home --> Units
    Workouts --> Units
    Home --> Client
    Workouts --> Client
    Client -->|"Bearer ES256 JWT"| Auth
    Auth --> ExRouter
    Auth --> WkRouter
    ExRouter -->|"SET LOCAL ROLE authenticated"| Exercises
    WkRouter -->|"SET LOCAL ROLE authenticated"| Sessions
    WkRouter -->|"SET LOCAL ROLE authenticated"| Sets
    Sets -->|"FK (session_id, user_id)"| Sessions
    Sets -->|"FK exercise_id RESTRICT"| Exercises
```

---

## 1. Database & Migration Layer (`supabase/`)

Three passwordless SQL migrations are introduced:

1. `supabase/migrations/20261214000001_create_workouts_schema_and_rls.sql` — creates `app.exercises`, `app.workout_sessions`, `app.workout_sets`, indexes, triggers, grants, and `FORCE RLS` policies.
2. `supabase/migrations/20261214000002_seed_standard_exercises.sql` — idempotently inserts the 45 curated standard catalog exercises (`ON CONFLICT (slug) DO NOTHING`).
3. `supabase/migrations/20261216000001_restrict_workout_sets_exercise_ownership.sql` — recreates the `app.workout_sets` `INSERT`/`UPDATE` policies with the exercise ownership check (Section 1.2).

*(Exact timestamp prefixes may adjust to the implementation date while preserving strict ordering.)*

### 1.1 Schema Definitions

#### `app.exercises`

```sql
CREATE TABLE app.exercises (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    slug TEXT,
    name TEXT NOT NULL,
    modality TEXT NOT NULL,
    muscle_group TEXT NOT NULL,
    equipment TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT exercises_owner_slug_check CHECK (
        (user_id IS NULL AND slug IS NOT NULL AND slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')
        OR (user_id IS NOT NULL AND slug IS NULL)
    ),
    CONSTRAINT exercises_name_length_check CHECK (
        char_length(btrim(name)) BETWEEN 1 AND 80
    ),
    CONSTRAINT exercises_modality_check CHECK (
        modality IN ('strength', 'cardio')
    ),
    CONSTRAINT exercises_muscle_group_check CHECK (
        muscle_group IN ('chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'full_body', 'cardio')
    ),
    CONSTRAINT exercises_equipment_check CHECK (
        equipment IN (
            'barbell', 'dumbbell', 'machine', 'cable', 'bodyweight',
            'kettlebell', 'band', 'cardio_machine', 'none', 'other'
        )
    )
);

CREATE UNIQUE INDEX exercises_global_slug_uq
    ON app.exercises (slug)
    WHERE user_id IS NULL;

CREATE UNIQUE INDEX exercises_user_name_uq
    ON app.exercises (user_id, lower(btrim(name)))
    WHERE user_id IS NOT NULL;

CREATE INDEX exercises_user_id_idx
    ON app.exercises (user_id)
    WHERE user_id IS NOT NULL;

CREATE TRIGGER set_app_exercises_updated_at
    BEFORE UPDATE ON app.exercises
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();
```

#### `app.workout_sessions`

```sql
CREATE TABLE app.workout_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    performed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    duration_seconds INTEGER,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT workout_sessions_id_user_uq UNIQUE (id, user_id),
    CONSTRAINT workout_sessions_title_length_check CHECK (
        char_length(btrim(title)) BETWEEN 1 AND 120
    ),
    CONSTRAINT workout_sessions_duration_check CHECK (
        duration_seconds IS NULL OR (duration_seconds >= 0 AND duration_seconds <= 86400)
    ),
    CONSTRAINT workout_sessions_notes_length_check CHECK (
        notes IS NULL OR char_length(notes) <= 2000
    )
);

CREATE INDEX workout_sessions_user_performed_idx
    ON app.workout_sessions (user_id, performed_at DESC, id DESC);

CREATE TRIGGER set_app_workout_sessions_updated_at
    BEFORE UPDATE ON app.workout_sessions
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();
```

#### `app.workout_sets`

```sql
CREATE TABLE app.workout_sets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    exercise_id UUID NOT NULL REFERENCES app.exercises(id) ON DELETE RESTRICT,
    entry_order INTEGER NOT NULL,
    set_number INTEGER NOT NULL,
    modality TEXT NOT NULL,
    reps INTEGER,
    weight_kg NUMERIC(6, 2),
    duration_seconds INTEGER,
    distance_km NUMERIC(7, 3),
    rpe NUMERIC(3, 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT workout_sets_session_owner_fk
        FOREIGN KEY (session_id, user_id)
        REFERENCES app.workout_sessions(id, user_id)
        ON DELETE CASCADE,
    CONSTRAINT workout_sets_entry_order_check CHECK (entry_order >= 0 AND entry_order <= 200),
    CONSTRAINT workout_sets_set_number_check CHECK (set_number >= 1 AND set_number <= 100),
    CONSTRAINT workout_sets_modality_check CHECK (modality IN ('strength', 'cardio')),
    CONSTRAINT workout_sets_reps_check CHECK (reps IS NULL OR (reps >= 1 AND reps <= 1000)),
    CONSTRAINT workout_sets_weight_kg_check CHECK (weight_kg IS NULL OR (weight_kg >= 0 AND weight_kg <= 2000)),
    CONSTRAINT workout_sets_duration_check CHECK (duration_seconds IS NULL OR (duration_seconds >= 1 AND duration_seconds <= 86400)),
    CONSTRAINT workout_sets_distance_km_check CHECK (distance_km IS NULL OR (distance_km >= 0 AND distance_km <= 1000)),
    CONSTRAINT workout_sets_rpe_check CHECK (
        rpe IS NULL OR (rpe >= 1.0 AND rpe <= 10.0 AND (rpe * 2) = trunc(rpe * 2))
    ),
    CONSTRAINT workout_sets_modality_fields_check CHECK (
        (modality = 'strength' AND reps IS NOT NULL AND duration_seconds IS NULL AND distance_km IS NULL)
        OR (modality = 'cardio' AND duration_seconds IS NOT NULL AND reps IS NULL AND weight_kg IS NULL)
    )
);

CREATE INDEX workout_sets_session_order_idx
    ON app.workout_sets (session_id, entry_order, set_number);

CREATE INDEX workout_sets_user_exercise_idx
    ON app.workout_sets (user_id, exercise_id);

CREATE INDEX workout_sets_exercise_id_idx
    ON app.workout_sets (exercise_id);
```

**Design notes on schema integrity:**
- **Composite FK `(session_id, user_id)`:** Guarantees at the database layer that a user can never attach a set to another user's session, while letting `app.workout_sets` enforce fast, subquery-free RLS directly on `user_id = (SELECT auth.uid())`.
- **`ON DELETE RESTRICT` on `exercise_id`:** Deleting a custom exercise that is still referenced by logged workout sets raises PostgreSQL `23503` (`foreign_key_violation`), which FastAPI translates into HTTP `409 conflict` (`"Cannot delete an exercise that is used in existing workout sessions."`) rather than silently destroying historical sets.
- **Account deletion readiness:** All user-owned tables reference `auth.users(id) ON DELETE CASCADE`, preserving V1 deletion readiness.

### 1.2 `FORCE ROW LEVEL SECURITY` Strategy & Least Privilege

Every new table revokes all privileges from `PUBLIC`, `anon`, and `elumia_api`, grants only `SELECT, INSERT, UPDATE, DELETE` to `authenticated`, and enforces both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`:

| Table | `SELECT` Policy | `INSERT` Policy | `UPDATE` Policy | `DELETE` Policy |
| :--- | :--- | :--- | :--- | :--- |
| **`app.exercises`** | `user_id IS NULL OR user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid()) AND slug IS NULL` | `USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()) AND slug IS NULL)` | `USING (user_id = (SELECT auth.uid()))` |
| **`app.workout_sessions`** | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` | `USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()))` | `USING (user_id = (SELECT auth.uid()))` |
| **`app.workout_sets`** | `user_id = (SELECT auth.uid())` | `user_id = (SELECT auth.uid())` AND referenced exercise is global or owned | `USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid())` AND referenced exercise is global or owned`)` | `USING (user_id = (SELECT auth.uid()))` |

- **Zero `USING (true)` policies:** Global exercises are explicitly matched via `user_id IS NULL` on `SELECT` only, and writes strictly require `user_id = (SELECT auth.uid())`.
- **InitPlan optimization:** Every policy wraps `auth.uid()` in `(SELECT auth.uid())` per [supabase/AGENTS.md](../../../supabase/AGENTS.md).
- **Cross-user custom exercise reference protection:** Because `app.exercises` hides other users' custom exercises under `SELECT` RLS, FastAPI's pre-write lookup (`SELECT id, modality FROM app.exercises WHERE id = ANY(%s)`) cannot see another user's custom exercise and rejects the request with `422 validation_error` without leaking existence.
- **Exercise ownership on `app.workout_sets` writes:** Foreign key checks bypass RLS, so the `INSERT` and `UPDATE` `WITH CHECK` clauses also require `EXISTS` a row in `app.exercises` matching `exercise_id` with `user_id IS NULL OR user_id = (SELECT auth.uid())`. This stops a set from pinning another user's custom exercise and blocking its deletion (`ON DELETE RESTRICT`).

### 1.3 Standard Exercise Catalog (45 Pre-Populated Exercises)

Seeded idempotently in `20261214000002_seed_standard_exercises.sql` (`user_id = NULL`, unique kebab-case `slug`):

- **Chest (5):** Barbell Bench Press, Incline Dumbbell Press, Dumbbell Fly, Push-Up, Chest Dip.
- **Back (6):** Conventional Deadlift, Pull-Up, Barbell Bent-Over Row, Lat Pulldown, Seated Cable Row, Single-Arm Dumbbell Row.
- **Legs (8):** Barbell Back Squat, Front Squat, Romanian Deadlift, Leg Press, Bulgarian Split Squat, Walking Lunge, Leg Curl, Standing Calf Raise.
- **Shoulders (5):** Overhead Press, Dumbbell Shoulder Press, Lateral Raise, Rear Delt Fly, Face Pull.
- **Arms (5):** Barbell Curl, Hammer Curl, Tricep Rope Pushdown, Overhead Tricep Extension, EZ-Bar Skullcrusher.
- **Core (4):** Plank, Hanging Leg Raise, Cable Woodchop, Ab Wheel Rollout.
- **Full Body (2):** Kettlebell Swing, Farmer's Carry.
- **Cardio (10):** Outdoor Run, Treadmill Run, Cycling, Stationary Bike, Rowing Machine, Swimming, Jump Rope, Elliptical, Stair Climber, Brisk Walk.

*(Total: 35 strength + 10 cardio = 45 standard exercises.)*

---

## 2. Backend API Layer (`apps/api/`)

### 2.1 Error Taxonomy & CORS Updates

- **`apps/api/src/api/schemas/errors.py`:** Add typed exceptions matching the existing canonical `ErrorResponse` envelope:
  - `ForbiddenError` (`403`, `code="forbidden"`)
  - `NotFoundError` (`404`, `code="not_found"`)
  - `ConflictError` (`409`, `code="conflict"`)
- **`apps/api/src/api/main.py`:**
  - Update `CORSMiddleware` `allow_methods` to `["GET", "POST", "PUT", "DELETE", "OPTIONS"]`.
  - Include `routers/exercises.py` and `routers/workouts.py`.

### 2.2 Endpoint Surface & OpenAPI Operations

All endpoints require `get_current_user` (valid `ES256` JWT) before `get_authenticated_db` (`SET LOCAL ROLE authenticated`). All request bodies use `model_config = ConfigDict(extra="forbid")`.

| Method & Path | `operation_id` | Status | Purpose |
| :--- | :--- | :--- | :--- |
| `GET /v1/exercises` | `listExercises` | `200` | List catalog + caller's custom exercises (`?modality=&muscle_group=&scope=all\|catalog\|custom&search=`) |
| `POST /v1/exercises` | `createExercise` | `201` | Create custom exercise (`409` on duplicate custom name) |
| `PUT /v1/exercises/{exercise_id}` | `updateExercise` | `200` | Update custom exercise (`403` on global catalog, `404` if missing/other user, `409` on duplicate name or changing `modality` while referenced by sets) |
| `DELETE /v1/exercises/{exercise_id}` | `deleteExercise` | `204` | Delete custom exercise (`403` on global catalog, `404` if missing/other user, `409` if referenced by sets) |
| `GET /v1/workouts/summary` | `getWorkoutSummary` | `200` | Weekly workout telemetry for `Home` (user's validated `profiles.timezone` ISO week) |
| `GET /v1/workouts` | `listWorkouts` | `200` | Server-filtered paginated workout history (`?session_type=all\|strength\|cardio\|hybrid&limit=20&offset=0`, newest first) returning `{ items, total, limit, offset, has_more }` with computed aggregates, `pr_count`, and ordered per-exercise summaries + set points (`exercises[]`) for History cards and intra-session `ConstellationChart` |
| `POST /v1/workouts` | `createWorkout` | `201` | Atomically create hybrid workout session + ordered sets (`1..200` sets); returns detail with `is_pr` |
| `GET /v1/workouts/{session_id}` | `getWorkout` | `200` | Fetch full session detail with ordered sets, exercise metadata, and derived `is_pr` flags (`404` if missing) |
| `PUT /v1/workouts/{session_id}` | `updateWorkout` | `200` | Atomically update session header and replace ordered sets inside one transaction (`404` if missing) |
| `DELETE /v1/workouts/{session_id}` | `deleteWorkout` | `204` | Delete session and cascade its sets (`404` if missing) |
| `POST /v1/workouts/{session_id}/duplicate` | `duplicateWorkout` | `201` | Atomically clone source session + sets into a new session (`performed_at` defaults to `now()`) without mutating source (`404` if missing) |

### 2.3 Key Request & Response Schemas

- **`ExerciseResponse`:** `{ id, slug: str | None, name, modality, muscle_group, equipment, is_custom: bool, is_in_use: bool, created_at, updated_at }` (`slug` is populated for the 45 standard catalog exercises and `null` for custom exercises, enabling deterministic local movement-artwork lookup; `is_custom` derived from `user_id IS NOT NULL`; `is_in_use` derived via `EXISTS (SELECT 1 FROM app.workout_sets WHERE exercise_id = e.id)` under RLS).
- **`ExerciseWriteRequest` (`extra="forbid"`):** `{ name (trimmed 1..80), modality, muscle_group, equipment }`. On `PUT /v1/exercises/{exercise_id}`, `name`, `muscle_group`, and `equipment` are always editable on user-owned exercises, while changing `modality` when the exercise is already referenced in `app.workout_sets` returns `409 conflict` (`"Cannot change modality of an exercise that is already used in workout sessions."`).
- **`WorkoutSetInput` (`extra="forbid"`):**
  - `exercise_id: UUID`
  - `entry_order: int` (`0..200`)
  - `set_number: int` (`1..100`)
  - `reps: int | None` (`1..1000`)
  - `weight_kg: float | None` (`0..2000`, rounded/validated to max 2 decimals; `0` normalized to `None` as the canonical bodyweight representation)
  - `duration_seconds: int | None` (`1..86400`)
  - `distance_km: float | None` (`0..1000`, rounded/validated to max 3 decimals; `0` normalized to `None` as the canonical duration-only cardio representation)
  - `rpe: float | None` (`1.0..10.0` in `0.5` steps)
  - *Cross-field validation:* FastAPI resolves each `exercise_id` against `app.exercises` (under RLS), verifies all IDs exist, and validates that every set's populated fields match the exercise's canonical `modality` (rejecting mismatched strength/cardio payloads with `422 validation_error`).
- **`WorkoutSessionWriteRequest` (`extra="forbid"`):**
  - `title: str` (trimmed `1..120`)
  - `performed_at: datetime | None` (optional ISO-8601 UTC timestamp; defaults to server UTC `now()` on `POST`, preserves the existing timestamp on `PUT` when omitted; future timestamps beyond `now() + 5 minutes` clock-skew tolerance are rejected with `422 validation_error`)
  - `duration_seconds: int | None` (`0..86400`)
  - `notes: str | None` (`<= 2000` chars)
  - `sets: list[WorkoutSetInput]` (`1..200` items)
- **`WorkoutDuplicateRequest` (`extra="forbid"`, optional body):**
  - `title: str | None` (defaults to source session's `title`)
  - `performed_at: datetime | None` (defaults to server UTC `now()`; same `+5 minutes` future bound)
- **`WorkoutSetResponse`:**
  - `{ id, exercise_id, exercise_slug: str | None, exercise_name, muscle_group, equipment, modality, entry_order, set_number, reps, weight_kg, duration_seconds, distance_km, rpe, is_pr: bool }`
- **`WorkoutSessionExerciseSetPoint`:**
  - `{ set_number: int, reps: int | None, weight_kg: float | None, duration_seconds: int | None, distance_km: float | None, is_pr: bool }`
- **`WorkoutSessionExerciseSummary`:**
  - `{ exercise_id: UUID, exercise_slug: str | None, exercise_name: str, modality: Modality, muscle_group: str, equipment: str, entry_order: int, set_count: int, min_reps: int | None, max_reps: int | None, top_weight_kg: float | None, top_duration_seconds: int | None, top_distance_km: float | None, has_pr: bool, sets: list[WorkoutSessionExerciseSetPoint] }`
- **`WorkoutSessionDetailResponse`:**
  - `{ id, title, performed_at, duration_seconds, notes, total_volume_kg, total_distance_km, pr_count, sets: list[WorkoutSetResponse], created_at, updated_at }`
- **`WorkoutSessionSummaryResponse`:**
  - `{ id, title, performed_at, duration_seconds, set_count, exercise_count, modalities: list[Modality], total_volume_kg, total_distance_km, pr_count, exercises: list[WorkoutSessionExerciseSummary], created_at, updated_at }` (where `exercises` is ordered by `entry_order ASC` and computed inside the same RLS transaction for the paginated page so History cards render the intra-session `ConstellationChart` and full exercise table with zero N+1 requests)
- **`WorkoutSessionListResponse` (`GET /v1/workouts`):**
  - `{ items: list[WorkoutSessionSummaryResponse], total: int, limit: int, offset: int, has_more: bool }`
- **`WorkoutSummaryResponse` (`GET /v1/workouts/summary`):**
  - `{ timezone, week_start_date, week_end_date, sessions_count, total_volume_kg, total_distance_km, weekly_streak_weeks, pr_count_this_week, last_session: LastSessionSummary | None }`

### 2.4 Backend-Computed `[pr: ★]` Algorithm

Derived dynamically on read inside the same RLS-scoped transaction using `workout_sets_user_exercise_idx` (`(user_id, exercise_id)`), restricted to `exercise_id = ANY(%s)` for the exercises present in the response. Every exercise yields **at most one winning set** (`DISTINCT ON (exercise_id)` / deterministic ranking) using a strict chronological tie-breaker (`s.performed_at ASC, ws.entry_order ASC, ws.set_number ASC, ws.id ASC`) so matching an existing record later in the same session or in a subsequent session does not create duplicate `[pr: ★]` badges or inflate `pr_count_this_week`:

1. **Weighted Strength (`modality = 'strength'` and `MAX(weight_kg) > 0` for that `exercise_id`):**
   - Rank by `weight_kg DESC NULLS LAST, reps DESC, performed_at ASC, entry_order ASC, set_number ASC, id ASC`.
   - Only the rank-1 set receives `is_pr = true`.
2. **Bodyweight Strength (`modality = 'strength'` and all sets have `weight_kg IS NULL`):**
   - Rank by `reps DESC, performed_at ASC, entry_order ASC, set_number ASC, id ASC`.
   - Only the rank-1 set receives `is_pr = true`.
3. **Distance Cardio (`modality = 'cardio'` and `MAX(distance_km) > 0` for that `exercise_id`):**
   - Rank by `distance_km DESC NULLS LAST, duration_seconds ASC, performed_at ASC, entry_order ASC, set_number ASC, id ASC` (faster duration wins at equal distance).
   - Only the rank-1 entry receives `is_pr = true`.
4. **Duration-Only Cardio (`modality = 'cardio'` and all entries have `distance_km IS NULL`):**
   - Rank by `duration_seconds DESC, performed_at ASC, entry_order ASC, set_number ASC, id ASC`.
   - Only the rank-1 entry receives `is_pr = true`.

`pr_count` on a session equals the count of **distinct `exercise_id`s** in that session that have an `is_pr = true` set (equivalently, the count of winning `is_pr = true` sets in that session). Because PRs are derived on read, editing or deleting any session immediately recalculates `[pr: ★]` accurately with zero stale flags.

### 2.5 Timezone-Aware Weekly Summary & Streak Algorithm

Inside `GET /v1/workouts/summary`:
1. Query `SELECT timezone FROM app.profiles WHERE id = %s`, then validate the value in Python via `zoneinfo.ZoneInfo` (falling back safely to `"UTC"` if missing, empty, or unrecognized so PostgreSQL `AT TIME ZONE` never fails). Dynamic ISO-week recalculation when a user changes `profiles.timezone` is by-design because `performed_at` is stored canonically in UTC.
2. Compute `current_week_start = date_trunc('week', now() AT TIME ZONE tz)::date` (PostgreSQL `date_trunc('week', ...)` uses ISO Monday start) and `current_week_end = current_week_start + 6`.
3. Aggregate current-week sessions where `(performed_at AT TIME ZONE tz)::date BETWEEN current_week_start AND current_week_end`:
   - `sessions_count = COUNT(DISTINCT session_id)`
   - `total_volume_kg = COALESCE(SUM(CASE WHEN modality = 'strength' THEN reps * COALESCE(weight_kg, 0) ELSE 0 END), 0)`
   - `total_distance_km = COALESCE(SUM(CASE WHEN modality = 'cardio' THEN COALESCE(distance_km, 0) ELSE 0 END), 0)`
4. Compute `weekly_streak_weeks`:
   - Fetch distinct active ISO week start dates `DISTINCT date_trunc('week', performed_at AT TIME ZONE tz)::date AS wk` ordered `DESC` (bounded by recent history).
   - Anchor `cursor = current_week_start` if `current_week_start` is active, else `current_week_start - 7 days` (so an active multi-week streak is not zeroed out on Monday morning before the week's first session).
   - Count consecutive weeks decrementing by 7 days while `cursor` is in the active set.
5. Compute `pr_count_this_week`: distinct `exercise_id`s appearing in current-week sessions that hold an active all-time PR in one of those current-week sessions.

---

## 3. Shared API Contract (`packages/api-client/`)

1. Run `uv run --directory apps/api python scripts/export_openapi.py` to update `packages/api-client/openapi.json`.
2. Run `pnpm --filter @elumia/api-client run generate` and `pnpm --filter @elumia/api-client run build` to emit typed SDK functions (`listExercises`, `createExercise`, `updateExercise`, `deleteExercise`, `getWorkoutSummary`, `listWorkouts`, `createWorkout`, `getWorkout`, `updateWorkout`, `deleteWorkout`, `duplicateWorkout`) and DTOs into `dist/`.
3. Verify zero drift with `uv run --directory apps/api python scripts/export_openapi.py --check`.

---

## 4. Cross-Platform Client Architecture (`apps/mobile/`)

### 4.1 Unit Conversion Utilities (`src/features/workouts/units.ts`)

All API calls strictly send and receive canonical `kg` and `km`. `units.ts` provides pure, unit-tested converters consuming `UnitSystem = ProfileResponse['unit_system']`:

- `KG_TO_LB = 2.2046226218`, `KM_TO_MI = 0.6213711922`.
- `parseDecimalInput(raw: string)` -> trims and normalizes localized decimal commas (`,` -> `.`) before numeric parsing (critical for European/Italian iOS & Android `decimal-pad` keyboards).
- `parseDurationInput(raw: string)` -> parses `MM:SS` (including `MM > 59`, e.g. `"65:30"`) and `H:MM:SS` (e.g. `"1:05:30"`), validating `SS` in `00..59` and total seconds in `1..86400`; returns `null` when invalid.
- `minutesInputToSeconds(raw: string)` / `secondsToMinutesInput(seconds: number | null)` -> converts optional session-level duration in integer minutes (`0..1440`) <-> `duration_seconds`.
- `formatWeight(weightKg: number | null, unitSystem: UnitSystem)` -> e.g. `"80 kg"` / `"176.4 lb"` (or `"BW"` when `weightKg == null || weightKg === 0`).
- `formatVolume(volumeKg: number, unitSystem: UnitSystem)` -> e.g. `"12,450 kg"` / `"27,448 lb"`.
- `formatDistance(distanceKm: number, unitSystem: UnitSystem)` -> e.g. `"5.00 km"` / `"3.11 mi"`.
- `formatDuration(seconds: number)` -> tabular `"45:00"` or `"1:05:30"`.
- `weightInputToKg(value: number | null, unitSystem: UnitSystem)` -> normalizes empty/`0` to `null`; otherwise converts and rounds to `2` decimals (`kg`).
- `kgToWeightInput(weightKg: number | null, unitSystem: UnitSystem)` -> string for numeric input field in user's active unit (`""` when `null`).
- `distanceInputToKm(value: number | null, unitSystem: UnitSystem)` -> normalizes empty/`0` to `null`; otherwise converts and rounds to `3` decimals (`km`).
- `kmToDistanceInput(distanceKm: number | null, unitSystem: UnitSystem)` -> string for numeric input field in user's active unit (`""` when `null`).
- **Zero round-trip drift in Edit mode:** Each editable set row retains its original canonical `originalWeightKg` / `originalDistanceKm` alongside its initial formatted input text. On `PUT /v1/workouts/{id}`, a cell is reconverted to `kg`/`km` **only** if the user actually modified its input string; untouched cells submit their exact original canonical value.

### 4.2 Precision Dock & Expo Router Layout (`src/app/(app)/`)

- **`src/app/(app)/_layout.tsx`:**
  - Expands the Style A Precision Dock from 2 tabs to **3 active tabs** (`home`, `workouts`, `profile`):
    - `home`: title `"Home"`, `tabBarButtonTestID: "tab-home"`, `SymbolView` `house.fill` / `home`
    - `workouts`: title `"Workouts"`, `tabBarButtonTestID: "tab-workouts"`, `SymbolView` `figure.strengthtraining.traditional` / `fitness_center` / `dumbbell` (verified against Expo SDK 58 `expo-symbols` docs prior to implementation)
    - `profile`: title `"Profile"`, `tabBarButtonTestID: "tab-profile"`, `SymbolView` `person.crop.circle.fill` / `person`
  - `Habits` remains unrendered until `US-0006`.
- **Nested Workouts Stack (`src/app/(app)/workouts/`) & Shared Visual Components (`src/features/workouts/`):**
  - `_layout.tsx`: `<Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.void } }} />`. The `(app)` Precision Dock remains visible on `workouts/index` and `workouts/exercises`, and is **hidden** on `workouts/new` and `workouts/[id]` so sticky action footers sit cleanly at the bottom without accidental tab switches.
  - **`exercise-artwork.ts` & `apps/mobile/assets/exercises/`:** Maps each of the 45 standard catalog `slug`s to a single-frame movement image (`US-0004` ships one shared placeholder image for all 45 standard slugs; the per-exercise illustrations are delivered by `TASK-0029` as `<slug>.png` / `.webp`) rendered inside a framed Observatory thumbnail with a left color bar. In the logger, session detail and history the bar matches the exercise's chart series color; in the exercise catalog and `ExercisePickerModal` it has one distinct color per muscle group, fixed across all themes and separate from the theme tokens (`CHEST` `#E5484D`, `BACK` `#3B7CF0`, `LEGS` `#2E9E4F`, `SHOULDERS` `#8B5CF6`, `ARMS` `#E8710A`, `CORE` `#64748B`, `FULL BODY` `#D6409F`, `CARDIO` `#0E9AA7`), and the row subtitle reads muscle group and equipment (e.g. `CHEST · Barbell`). User custom exercises (`slug == null`) render a crisp Observatory SVG fallback keyed by `muscle_group`/`equipment`.
  - **`ConstellationChart.tsx`:** Intra-session `Constellation Workout Map` built with `react-native-svg` (already installed, zero new dependencies). Plots `Set 1 → Set N` on the X-axis with one color-coded trajectory per exercise (deterministic Observatory series palette) normalized to `0..100%` per exercise so weighted strength (`weight_kg`), bodyweight strength (`reps`), and cardio (`distance_km` or `duration_seconds`) coexist cleanly on the same astrometric grid; `PR★` nodes render with a dashed `brandAmber` target ring.
  - `index.tsx` (`/(app)/workouts`): Workout History screen (**Precision Log Feed**) — compact header with primary Group A `+ Log Workout` CTA and secondary `Catalog` button (no top `Duplicate Last` banner), followed by a single `SegmentedControl` filter (`All | Strength | Cardio | Hybrid`, wired server-side to `GET /v1/workouts?session_type=...&limit=20&offset=0`, newest first `performed_at DESC`) with `has_more`-driven pagination (`Load more`). Each session renders as an `ObservatoryCard` structured top-to-bottom as: (1) header bar with session title (e.g., `Push Day 2`), local date/duration, and `brandAmber` `[pr: ★ N]` tag when `pr_count > 0`; (2) normalized intra-session `ConstellationChart` (`Set 1 → Set N`, color-coded per exercise); (3) **complete uncapped compact exercise table** listing every exercise in the session (far-left framed single-frame movement artwork with chart color bar, exercise name, set/rep or duration summary, and top weight/time with `★` if PR); and (4) compact footer with inline `Duplicate` action (`POST /v1/workouts/{id}/duplicate` with in-flight lock -> navigates to `/(app)/workouts/[new_id]?mode=edit`). Includes loading state, retryable `ErrorBanner`, and distinct empty states for *no workouts yet* (`+ Log Workout`) vs. *no matches for active filter* (`Reset filter`).
  - `new.tsx` (`/(app)/workouts/new`): Hybrid Workout Logger (**Grouped Exercise Blocks**) — **minimal header** with Style B terminal underline title input (`> ...`) and a **single collapsible metadata accordion** (`Today HH:mm · Duration — · Notes — [▾]`) housing date/time, optional session duration in integer minutes (`MIN`, `0..1440`), and `Notes` so the first exercise block starts immediately above the fold. Ordered exercise blocks render as `ObservatoryCard`s (`BLK.01 // <Exercise>`) with the exercise movement thumbnail, `↑`/`↓` block reorder (`entry_order` renumbered `0..N-1` on save), `Remove Exercise`, and a **per-block `[+RPE]` toggle** in the block header (default off so set rows stay wide `# | REPS | KG/LB | ×` or `# | MIN:SEC | KM/MI | ×` on mobile; auto-enabled in Edit/Duplicate when any set in that block has `rpe != null`). Inside each block, Style A boxed numeric inputs use right-aligned unit cells (`KG`/`LB`, `REPS`, `MIN:SEC` accepting `MM:SS` including `MM > 59` or `H:MM:SS`, `KM`/`MI`, optional `RPE` `1.0..10.0` step `0.5`), `+ Add Set` auto-prefills the previous set's values, and removing a set (`set_number` renumbered `1..M` on save) is disabled when only 1 set remains in the block so empty 0-set blocks cannot occur. Once at least one block exists, an inline `+ Add Exercise` button below the last block opens the same `ExercisePickerModal` as the footer `[ + Exercise ]`. Uses 2-level validation (inline per-field/per-cell validation before submit + top `ErrorBanner` for server `422`/`409`/network errors while preserving all unsaved form state) and disables mutating CTAs while in-flight. Uses a **sticky bottom footer** (`[ + Exercise ]` + `[ Save ]`, with the Precision Dock hidden). `[ + Exercise ]` opens `ExercisePickerModal` (**grouped by muscle-group sections** `CHEST`, `BACK`, `LEGS`, `SHOULDERS`, `ARMS`, `CORE`, `FULL BODY`, `CARDIO`, `CUSTOM` with no extra horizontal chips, text search, inline `+ Custom` creation, and movement thumbnails), mapping grouped blocks cleanly to the flat `sets[]` array saved via `POST /v1/workouts` (navigating to `/[id]` on success).
  - `[id].tsx` (`/(app)/workouts/[id]`): Session Detail & Edit screen — displays top bar (`← History` on left, `Delete` with explicit confirmation on right), session telemetry header, extended intra-session `ConstellationChart`, and grouped exercise blocks with movement thumbnails and per-set `brandAmber` `[pr: ★]` `TelemetryTag` badges (`[pr: ★ 100kg]` / `[pr: ★ 5.00km]`), plus a top `brandAmber` `[pr: ★ N]` summary banner after saving when personal records are achieved. Read mode uses a **sticky bottom action bar** (`[ Edit ]` + `[ Duplicate ]`, with the Precision Dock hidden). Supports opening directly in edit mode via `?mode=edit` (used immediately after `POST /v1/workouts/{id}/duplicate`), showing an explicit cloned-session banner (`"Session duplicated · Edit below or Discard"`) with a `Discard` action (`DELETE /v1/workouts/{new_id}`) alongside the sticky footer (`[ + Exercise ]` + `[ Save ]` via `PUT /v1/workouts/{new_id}` with per-cell dirty tracking to avoid unit round-trip drift) and a Back-navigation guard offering *Keep as-is / Discard clone / Continue editing*. Enforces in-flight locks on all mutating CTAs, loading state, and retryable `ErrorBanner`.
  - `exercises.tsx` (`/(app)/workouts/exercises`): Exercise Catalog & Custom Exercises manager — top bar with `+ Custom` button and text search, **`MY CUSTOM` section pinned at the top** (with `Edit`/`Delete` controls) followed by **muscle-group sections** (`CHEST`, `BACK`, `LEGS`, ..., `CARDIO`) of the 45 standard read-only exercises with movement thumbnails (consistent with `ExercisePickerModal`). Creating or editing a custom exercise opens a dedicated **Modal** form. Uses `ExerciseResponse.is_in_use` to disable `modality` changes and `Delete` on in-use custom exercises with a clear inline explanation, while still surfacing authoritative backend `409` errors via `ErrorBanner` (and providing loading + retryable error states).

### 4.3 `Home` Weekly Summary Replacement (`src/app/(app)/home.tsx`)

- Removes `home-workspace-ready-card` (`SEC.02 // WORKSPACE`) and the temporary `US-0003` UI Specimen cards (`SEC.03`–`SEC.05`).
- Retains the personalized Welcome Header (`ElumiaLogo`, `UserAvatar`, `display_name`) and moves `home-preferences-card` (`SEC.02 // ACCOUNT & THEME`) below the Weekly Summary, demoting its `Customize profile & appearance` button from `primary` to `secondary` wireframe so `+ Log Workout` is the sole `brandAmber` primary CTA on `Home`.
- Introduces **`home-weekly-summary-card` (`SEC.01 // WEEKLY TELEMETRY`)** above Account & Theme, powered by `GET /v1/workouts/summary` (re-fetched on screen focus via `useFocusEffect` so returning from logging a workout updates immediately):
  - Header telemetry shows ISO week range (`YYYY-MM-DD .. YYYY-MM-DD`).
  - `TelemetryTag` row: `[streak: Nw]` (`tone="accent"` when `> 0`) and `[pr: ★ N]` (`tone="amber"`, rendered when `pr_count_this_week > 0`).
  - 3-column `1px` gridded tabular monospace (`JetBrains Mono`) metric cells: **Sessions** (`sessions_count`), **Volume** (`formatVolume(total_volume_kg, unitSystem)`), and **Distance** (`formatDistance(total_distance_km, unitSystem)`).
  - Clickable `LAST · <title> →` shortcut row when `last_session` is non-null, navigating directly to `/(app)/workouts/[last_session.id]`.
  - Primary Group A CTA: `+ Log Workout` (`testID="home-log-workout-button"`, navigating to `/(app)/workouts/new`), paired with secondary `History` shortcut (`/(app)/workouts`).
  - Zero-shift empty state (0 sessions): preserves the 3-column KPI grid with `0` / `0 kg` (or `0 lb`) / `0.00 km` (or `0.00 mi`) in `inkMuted`, renders `[status: awaiting log]` (`tone="muted"`) + concise Observatory prompt, alongside loading indicator and retryable `ErrorBanner` on transient API errors.

---

## 5. Verification Plan

Every change must satisfy [DEFINITION_OF_DONE.md](../../delivery/DEFINITION_OF_DONE.md):

1. **Supabase / PostgreSQL (`supabase/`):**
   - `pnpm exec supabase start` and `pnpm exec supabase db reset` (verifies clean migration apply and idempotent 45-exercise catalog seed).
   - *Truthful reporting:* `supabase/tests/` (`pgTAP`) remains unconfigured and will be reported explicitly as deferred.
2. **Backend API & RLS Integration (`apps/api/`):**
   - `uv run ruff check`
   - `uv run pytest -rs` covering:
     - **RLS integration (`tests/test_rls_integration.py`):** global catalog readable by authenticated users and strictly immutable (`INSERT`/`UPDATE`/`DELETE` denied); custom exercises, sessions, and sets isolated between User A and User B; `elumia_api` fail-closed without `SET LOCAL ROLE authenticated`; `CHECK` constraints for strength/cardio modality integrity; `ON DELETE RESTRICT` on referenced custom exercise; `ON DELETE CASCADE` on session and `auth.users` deletion.
     - **API unit/router tests (`tests/test_exercises.py`, `tests/test_workouts.py`):** CRUD, validation (`422`, `extra="forbid"`, mismatched modality, future `performed_at > +5 min`, `0 -> null` normalization, `PUT` preserving omitted `performed_at`), `403`/`404`/`409` error envelopes (including `409` on changing `modality` of an in-use custom exercise and `is_in_use` flag), server-side `session_type` filtering + paginated envelope (`total`, `has_more`), atomic duplication without mutating source, derived `[pr: ★]` across weighted strength, bodyweight strength, distance cardio (with `MIN(duration_seconds)` tie-breaker), and duration-only cardio (strict single chronological winner on ties + recalculation after edit/delete), and timezone-aware weekly summary (including invalid timezone fallback to `"UTC"` and Monday-morning streak preservation).
   - `uv run python scripts/export_openapi.py --check`
3. **Shared API Client (`packages/api-client/`):**
   - `pnpm --filter @elumia/api-client run generate`
   - `pnpm --filter @elumia/api-client run build`
4. **Mobile & Web Client (`apps/mobile/`):**
   - `pnpm run typecheck:mobile`
   - `pnpm run lint:mobile`
   - `pnpm --filter mobile run test` covering:
     - `units.test.ts` (`kg↔lb`, `km↔mi`, localized `,` -> `.` decimal parsing, `MM:SS` / `H:MM:SS` duration parsing & formatting, session minutes conversion, `0 -> null` normalization, rounding edge cases);
     - `home-shell.test.tsx` (Weekly Summary rendering in metric & imperial, empty/error/retry states, `+ Log Workout` navigation, 3-tab Precision Dock);
     - `workouts-flow.test.tsx` (server-filtered history list + empty filter vs. empty history states, hybrid workout creation with inline validation & disabled last-set removal, session detail with `[pr: ★]` badges, zero-drift imperial edit round-trip, delete, "Duplicate previous session" with Back guard & `Discard`, and custom exercise CRUD with `is_in_use` protections).
5. **Independent Review:** Mandatory Deep review on PostgreSQL schema/RLS migrations (`supabase/`) and substantive backend/mobile code per [AGENTS.md](../../../AGENTS.md) and [MODEL_ROUTING.md](../../operations/MODEL_ROUTING.md).
