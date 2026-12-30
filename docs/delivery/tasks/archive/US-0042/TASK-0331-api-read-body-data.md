# TASK-0331: API: read body data

- **ID:** `TASK-0331`
- **Tracking Issue:** `#480`
- **Parent User Story:** `US-0042` (`#446`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0330`
- **Size estimate:** `2 files / ~40 lines`
- **Planned PR:** 2/3

## Technical Objective

Add `GET /v1/me/body`, which returns the caller's values, all empty when there is no row (AC-1, AC-3).

Story: [US-0042](../../../../requirements/user-stories/US-0042-body-data-suggested-targets.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `apps/api/src/api/routers/body.py`
- **Files to create / modify:** `apps/api/src/api/routers/body.py`, `apps/api/src/api/README.md`; tests `apps/api/tests/test_body.py`; regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Read the caller's row in the RLS transaction.
2. Regenerate the client and update the contract.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** Tests cover a full row, a partial one, none, and another user's data that never appears.

## Security and Data Impact

- **Data / Auth / Storage:** reads and writes only the caller's data through JWT checks and RLS; inputs are validated.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS`
