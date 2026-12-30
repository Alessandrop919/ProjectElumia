# TASK-0339: API: volume of the previous session of the same template

- **ID:** `TASK-0339`
- **Tracking Issue:** `#488`
- **Parent User Story:** `US-0043` (`#447`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0338`
- **Size estimate:** `2 files / ~80 lines`
- **Planned PR:** 1/2

## Technical Objective

The session detail returns the volume of the latest earlier session of the same template, or `null` (AC-6).

Story: [US-0043](../../../../requirements/user-stories/US-0043-session-report.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `apps/api/src/api/routers/workouts.py` (detail query, `template_id`); `apps/api/src/api/schemas/workouts.py` (`WorkoutSessionDetailResponse`)
- **Files to create / modify:** `apps/api/src/api/routers/workouts.py`, `apps/api/src/api/schemas/workouts.py`; tests `apps/api/tests/test_workouts.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Find the latest session of the same template before this one, with a stable rule for equal times.
2. Return `null` without a template, without an earlier session, or without volume.
3. Regenerate the client.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** Tests cover each `null` case, sessions entered out of order, equal times, and two users.

## Security and Data Impact

- **Data / Auth / Storage:** reads and writes only the caller's data through JWT checks and RLS; inputs are validated.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS`
