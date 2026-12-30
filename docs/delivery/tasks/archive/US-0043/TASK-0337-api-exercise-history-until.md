# TASK-0337: API: exercise history up to a date

- **ID:** `TASK-0337`
- **Tracking Issue:** `#486`
- **Parent User Story:** `US-0043` (`#447`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~40 lines`
- **Planned PR:** 1/2

## Technical Objective

Add an optional `until` to the exercise history request, which leaves out later sessions (AC-3).

Story: [US-0043](../../../../requirements/user-stories/US-0043-session-report.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `apps/api/src/api/routers/exercise_insights.py` (`listExerciseHistory`); `docs/designs/features/us-0024-exercise-insights.md` (history)
- **Files to create / modify:** `apps/api/src/api/routers/exercise_insights.py`; tests `apps/api/tests/test_exercise_insights.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Accept a date and time with an offset; reject one without it with `422`.
2. Apply it to the items, `total`, and `has_more`. A session at exactly that time is included.
3. Regenerate the client.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** Tests cover before, at, and after the limit, pages with a limit, and an unchanged result without it.

## Security and Data Impact

- **Data / Auth / Storage:** reads and writes only the caller's data through JWT checks and RLS; inputs are validated.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS`
