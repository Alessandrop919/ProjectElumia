# TASK-0112: API: Exercise History Endpoint (`listExerciseHistory`)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0112`
- **Tracking Issue:** `#171`
- **Parent User Story:** `US-0024` (`#169`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0111`
- **Size estimate:** `2 files / ~120 lines`

## Technical Objective

Add `GET /v1/exercises/{exercise_id}/history` (`listExerciseHistory`), reusing the shared read and ranking from `TASK-0111`: sessions newest first, every set with `is_best`, `is_record_event`, and `limit`/`offset` pagination with the `listWorkouts` bounds (`AC-6`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0024-exercise-insights.md](../../../../designs/features/us-0024-exercise-insights.md) — Sections 2.1–2.3 and 2.5 (lines 94–154, 171–200)
  - `apps/api/src/api/routers/exercise_insights.py` and `apps/api/src/api/schemas/exercise_insights.py` (from `TASK-0111`)
- **Files to create / modify:**
  - Modify `apps/api/src/api/schemas/exercise_insights.py` (`ExerciseHistoryEntry`, `ExerciseHistoryResponse`)
  - Modify `apps/api/src/api/routers/exercise_insights.py` (history endpoint)
  - Tests: extend `apps/api/tests/test_exercise_insights.py` and `apps/api/tests/test_rls_integration.py`
- **Files NOT to touch:** `routers/workouts.py`, `routers/exercises.py`, `main.py`, `supabase/**`, `packages/api-client/**`.

## Execution Plan

1. Add the history response schemas of design Section 2.5.
2. Build history entries from the shared read: order `performed_at DESC, session id DESC`, sets by `entry_order` then `set_number`, flags from the Section 2.3 walk.
3. Apply `limit` (`1..100`, default `20`) and `offset` (`0..9223372036854775807`) and return `total` and `has_more`.
4. Write API and RLS integration tests.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check` (drift expected until `TASK-0113`) — from `apps/api/`.
- **Expected verification outcomes:**
  - `limit` `0` and `101` rejected with `422`; `has_more` correct on the last page and past the end.
  - Exactly one `is_best` set per entry; an exercise repeated in two blocks lists all sets; `is_record_event` matches the events returned by `getExerciseInsights`.
  - Unknown id and another user's custom exercise return `404`; RLS integration isolation; skips reported via `-rs`.

## Security and Data Impact

- **Data / Auth / Storage:** read-only, same isolation as `TASK-0111`; query parameters validated with bounds.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** pagination is done in Python over all sessions (design `shortcut:` in Section 2.2).
- **Rollback strategy:** revert the endpoint and schema additions.

## Review

- [x] Independent review verdict: `PASS` (Round 1; no findings).
