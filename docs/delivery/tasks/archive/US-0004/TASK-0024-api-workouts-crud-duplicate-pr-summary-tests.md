# TASK-0024: FastAPI Hybrid Workouts CRUD, Atomic Duplication, Derived `[pr: ★]`, Weekly Summary (`/v1/workouts`) & RLS Tests

- **ID:** `TASK-0024`
- **Tracking Issue:** `#37`
- **Parent User Story:** `US-0004` (`#34`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0023`

## Technical Objective

Implement the `/v1/workouts` FastAPI vertical slice per Sections 2.2–2.5 of [us-0004-workouts-core.md](../../../../designs/features/us-0004-workouts-core.md): hybrid session CRUD (`listWorkouts`, `createWorkout`, `getWorkout`, `updateWorkout`, `deleteWorkout`), atomic session duplication (`duplicateWorkout`), read-time `[pr: ★]` calculation across all 4 modality rules, timezone-aware weekly telemetry & streak (`getWorkoutSummary`), and full `app.workout_sessions` / `app.workout_sets` RLS integration tests (`US-0004` AC-1, AC-3, AC-4).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`, `apps/api/src/api/README.md`, `apps/api/src/api/main.py`, `apps/api/src/api/schemas/errors.py`, `apps/api/src/api/routers/exercises.py`, `apps/api/tests/conftest.py`, `apps/api/tests/test_rls_integration.py`, `docs/designs/features/us-0004-workouts-core.md` (Sections 2.2–2.5)
- **Files to create / modify:**
  - Create `apps/api/src/api/schemas/workouts.py`
  - Create `apps/api/src/api/routers/workouts.py`
  - Modify `apps/api/src/api/main.py` (include `workouts.router`)
  - Create `apps/api/tests/test_workouts.py`
  - Modify `apps/api/tests/test_rls_integration.py` (add `app.workout_sessions` & `app.workout_sets` RLS isolation, `CHECK` constraints, `ON DELETE RESTRICT`, and `ON DELETE CASCADE` tests)
- **Files NOT to touch:** `supabase/migrations/**`, `packages/api-client/**`, `apps/mobile/**`, `apps/api/src/api/routers/exercises.py`

## Execution Plan

1. Create `apps/api/src/api/schemas/workouts.py` defining `extra="forbid"` request schemas (`WorkoutSetInput`, `WorkoutSessionWriteRequest`, `WorkoutDuplicateRequest`) and response schemas (`WorkoutSetResponse` including `exercise_slug: str | None`, `WorkoutSessionExerciseSetPoint`, `WorkoutSessionExerciseSummary`, `WorkoutSessionDetailResponse`, `WorkoutSessionSummaryResponse` including ordered `exercises[]`, `WorkoutSessionListResponse`, `WorkoutSummaryResponse`, `LastSessionSummary`) with exact bounds, `0.5`-step RPE validation, `0 -> None` normalization for `weight_kg` and `distance_km`, and `performed_at` future-bound validation (`<= now() + 5 minutes` clock-skew tolerance; preserved on `PUT` when omitted).
2. Create `apps/api/src/api/routers/workouts.py` implementing all 7 endpoints with exact `operation_id`s (`getWorkoutSummary`, `listWorkouts`, `createWorkout`, `getWorkout`, `updateWorkout`, `deleteWorkout`, `duplicateWorkout`), ensuring `/v1/workouts/summary` is registered before `/v1/workouts/{session_id}`:
   - Resolve all `exercise_id`s inside the RLS transaction and reject unknown/other-user IDs or strength/cardio modality mismatches with `422 validation_error`.
   - Implement `GET /v1/workouts` with server-side filtering (`?session_type=all|strength|cardio|hybrid&limit=20&offset=0`) returning the paginated `WorkoutSessionListResponse` envelope (`{ items, total, limit, offset, has_more }`), populating each session's ordered `exercises[]` summary rows and set points (`WorkoutSessionExerciseSummary` / `WorkoutSessionExerciseSetPoint`) inside the same RLS transaction for History cards and the intra-session `ConstellationChart`.
   - Implement read-time derived `is_pr` and `pr_count` per Section 2.4 using a strict single chronological winner per exercise (`performed_at ASC, entry_order ASC, set_number ASC, id ASC`) across all 4 rules (weighted strength with `reps` tie-breaker, bodyweight strength, distance cardio with fastest `MIN(duration_seconds)` tie-breaker, duration-only cardio).
   - Implement `GET /v1/workouts/summary` per Section 2.5 validating `app.profiles.timezone` via `zoneinfo.ZoneInfo` (safe fallback to `"UTC"` if missing/empty/invalid), ISO Monday–Sunday week boundaries, Monday-morning streak preservation, and `pr_count_this_week`.
   - Implement `POST /v1/workouts/{session_id}/duplicate` atomically cloning header + ordered sets without mutating the source session (same `+5 minutes` future bound on optional `performed_at`).
3. Register `workouts.router` in `apps/api/src/api/main.py`.
4. Add targeted tests in `apps/api/tests/test_workouts.py` (hybrid CRUD, modality mismatch `422`, `0 -> null` normalization, future `performed_at > +5 min` `422`, `PUT` preserving omitted `performed_at`, boundary `1..200` sets, server-side `session_type` filtering + paginated envelope `total`/`has_more`, atomic duplication, all 4 PR rules including distance cardio `MIN(duration_seconds)` tie-breaker + strict single chronological winner on ties + recalculation after edit/delete, timezone-aware summary + invalid timezone fallback to `"UTC"` + Monday-morning streak) and extend `apps/api/tests/test_rls_integration.py` for sessions/sets isolation, `CHECK` constraints, `ON DELETE RESTRICT`, and `ON DELETE CASCADE`.

## Verification and Test Plan

- **Commands to run (from `apps/api/`):** `uv run ruff check` and `uv run pytest -rs`
- **Expected verification outcomes:** Zero lint issues; all unit and local Supabase RLS integration tests pass (`US-0004` AC-1, AC-3, AC-4). Report any skipped integration tests truthfully.

## Security and Data Impact

- **Data / Auth / Storage:** All reads/writes execute inside `get_authenticated_db` (`SET LOCAL ROLE authenticated`) after `ES256` JWT verification; cross-user exercise references are rejected via RLS-scoped lookup without leaking existence.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** FastAPI path ordering (`/v1/workouts/summary` must precede `/v1/workouts/{session_id}`); decimal/float precision when comparing `weight_kg`/`distance_km` against `MAX(...)` for `is_pr` (use `Decimal` comparisons before JSON serialization).
- **Rollback strategy:** `git checkout -- apps/api/src/api/main.py apps/api/tests/test_rls_integration.py` and delete new workout schema/router/test files prior to commit.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (Round 2 `Mandatory Deep` isolated review; Round 1 findings on PR regression tests, `performed_at` UTC `OverflowError`, and `offset` int64 bound resolved and verified).
- **Closeout (2026-12-16):** verified against the Definition of Done on `a2b50cd` (PR #43 merged). `ruff check` clean, `pytest -rs` 158 passed, none skipped.
