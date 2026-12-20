# TASK-0111: API: Exercise Insights Summary Endpoint (`getExerciseInsights`)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0111`
- **Tracking Issue:** `#170`
- **Parent User Story:** `US-0024` (`#169`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `none`
- **Size estimate:** `3 files / ~280 lines`

## Technical Objective

Add `GET /v1/exercises/{exercise_id}/insights` (`getExerciseInsights`): the shared read, the `US-0004` ranking key, best set per session, record events, e1RM, and the strength or cardio summary, as specified in the design (`AC-1`–`AC-5`, `AC-7`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md), [apps/api/README.md](../../../../../apps/api/README.md)
  - [us-0024-exercise-insights.md](../../../../designs/features/us-0024-exercise-insights.md) — Sections 2.1–2.5 (lines 94–206)
  - `apps/api/src/api/routers/workouts.py` — `_SELECT_PR_WINNERS_SQL` (lines 198–222), `list_workouts` (lines 821–891)
- **Files to create / modify:**
  - Create `apps/api/src/api/schemas/exercise_insights.py` (`ExerciseInsightsResponse`, `StrengthInsights`, `CardioInsights`, `ExerciseRecordEvent`, `ExerciseHistorySet`)
  - Create `apps/api/src/api/routers/exercise_insights.py` (router, shared read, ranking helpers, endpoint)
  - Modify `apps/api/src/api/main.py` (register the router after the exercises router)
  - Tests: create `apps/api/tests/test_exercise_insights.py`; extend `apps/api/tests/test_rls_integration.py`
- **Files NOT to touch:** `routers/workouts.py`, `routers/exercises.py`, existing schemas, `supabase/**`, `packages/api-client/**`.

## Execution Plan

1. Add the schemas of design Section 2.5 used by this endpoint (`extra="forbid"`).
2. Implement the exercise lookup (`NotFoundError` when RLS hides it) and the shared read of Section 2.2, with `ws.user_id` set to the authenticated user.
3. Implement the ranking key, best set, and record-event walk of Section 2.3, and the summary and e1RM rules of Section 2.4, in `Decimal`.
4. Expose the endpoint and register the router; write API and RLS integration tests.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check` (expected to report drift until `TASK-0113`; report it, do not commit the export) — all from `apps/api/`.
- **Expected verification outcomes:**
  - e1RM boundaries: `reps` `1` (equals weight), `12` (Epley), `13` and weight `0` (no e1RM); bodyweight-only exercise reports `max_reps` only.
  - Cardio: distance only, duration only, both (best pace); `null` values when absent.
  - Record events with equal repeats (not events), zero weights, and two sessions sharing `performed_at` with interleaved `entry_order`; the last event's `record_set.set_id` equals the set `getWorkout` marks `is_pr`.
  - Never-logged exercise returns `200` with `session_count = 0`; unknown id and another user's custom exercise return `404`; malformed id `422`.
  - RLS integration (local Supabase): two users on the same catalog exercise see only their own sessions; skips reported via `-rs`.
  - Existing workout and summary tests pass unchanged (`AC-12`).

## Security and Data Impact

- **Data / Auth / Storage:** read-only; runs under `AuthenticatedDb` (RLS) with an explicit `ws.user_id` filter; no schema or policy change.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the Python ranking key drifting from `_SELECT_PR_WINNERS_SQL`; covered by the consistency test.
- **Rollback strategy:** delete the two new files and the router registration.

## Review

- [x] Independent review verdict: `PASS` (Round 2; Round 1 `Should fix` resolved: added cardio `distance_km = 0` boundary and equal-distance `duration_seconds` tie-breaking unit tests in `apps/api/tests/test_exercise_insights.py`).
