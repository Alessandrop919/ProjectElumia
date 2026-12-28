# TASK-0345: API: workout summary of a chosen week

- **ID:** `TASK-0345`
- **Tracking Issue:** `#494`
- **Parent User Story:** `US-0044` (`#448`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `none`
- **Size estimate:** `3 files / ~90 lines`
- **Planned PR:** 1/2

## Technical Objective

Add an optional `week_start` to the workout summary, with the same rules as the weekly briefing (AC-5).

Story: [US-0044](../../../../requirements/user-stories/US-0044-home-past-day.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `apps/api/src/api/routers/workouts.py` (summary); `apps/api/src/api/routers/observatory.py` (`_resolve_week_start`)
- **Files to create / modify:** `apps/api/src/api/services/weeks.py` (new), `apps/api/src/api/routers/observatory.py`, `apps/api/src/api/routers/workouts.py`; tests `apps/api/tests/test_workouts.py`, `apps/api/tests/test_observatory_router.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Move `_resolve_week_start` and its first allowed week from `observatory.py` to `services/weeks.py`, unchanged, and use it in both routers. `observatory.py` already imports from `workouts.py`, so the opposite import would be a cycle.
2. Compute totals, records, and streak as of the chosen week.
3. Keep the latest session as it is today, and regenerate the client.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** Tests cover a past week, the current one, a future one, a day that is not Monday, weeks across a change of clock, and an unchanged result without the parameter.

## Security and Data Impact

- **Data / Auth / Storage:** reads and writes only the caller's data through JWT checks and RLS; inputs are validated.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (Round 1; `Must fix`: none, `Should fix`: none, `Nice to have`: 1 — document `services/weeks.py` in `apps/api/src/api/README.md`)
