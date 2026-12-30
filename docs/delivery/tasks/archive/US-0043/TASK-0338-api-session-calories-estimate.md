# TASK-0338: API: estimate the calories burned in a session

- **ID:** `TASK-0338`
- **Tracking Issue:** `#487`
- **Parent User Story:** `US-0043` (`#447`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0333`
- **Size estimate:** `3 files / ~140 lines`
- **Planned PR:** 1/2

## Technical Objective

The session detail returns `estimated_kcal`, or `null`, and whether only the body weight is missing (AC-5).

Story: [US-0043](../../../../requirements/user-stories/US-0043-session-report.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `docs/designs/features/us-0042-body-data.md` (calories burned); `apps/api/src/api/routers/workouts.py` (detail query and mapping); `apps/api/src/api/schemas/workouts.py` (`WorkoutSessionDetailResponse`); `apps/api/src/api/services/energy.py`
- **Files to create / modify:** `apps/api/src/api/services/energy.py`, `apps/api/src/api/routers/workouts.py`, `apps/api/src/api/schemas/workouts.py`; tests `apps/api/tests/test_energy.py`, `apps/api/tests/test_workouts.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Add the estimate as a pure function in `energy.py`.
2. Read the current weight of the caller with the detail. Store nothing.
3. Return the same fields wherever the detail is returned: read, create, update, and duplicate.
4. Regenerate the client.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** Tests check the examples of the design: strength, cardio, both, no RPE, high RPE, no duration, and no weight.

## Security and Data Impact

- **Data / Auth / Storage:** Uses personal health data of the caller only; the weight itself is not returned.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS`
- Deviations to assess: `apps/api/tests/test_exercise_insights.py` (+6 lines in `_FakeInsightsCursor` for `SELECT weight_kg FROM app.body_data` queried by `GET /v1/workouts/{session_id}` inside `test_exercise_insights_and_workouts_pr_parity`).
