# TASK-0330: API: save body data

- **ID:** `TASK-0330`
- **Tracking Issue:** `#479`
- **Parent User Story:** `US-0042` (`#446`)
- **Status:** `Done`
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0329`
- **Size estimate:** `4 files / ~160 lines`
- **Planned PR:** 2/3

## Technical Objective

Add `PUT /v1/me/body`, which stores the whole set of optional values (AC-1 to AC-3).

Story: [US-0042](../../../../requirements/user-stories/US-0042-body-data-suggested-targets.md).

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`; `docs/designs/features/us-0042-body-data.md` (ranges); `apps/api/src/api/routers/me.py`; `apps/api/src/api/schemas/errors.py`; `apps/api/src/api/README.md`
- **Files to create / modify:** `apps/api/src/api/routers/body.py` (new), `apps/api/src/api/schemas/body.py` (new), `apps/api/src/api/main.py`, `apps/api/src/api/README.md`; tests `apps/api/tests/test_body.py` (new); regenerated `packages/api-client/openapi.json` and `src/generated/`, plus its README lists if they change
- **Files NOT to touch:** `supabase/`, `apps/mobile/`, `docs/`

## Execution Plan

1. Validate types and ranges; a missing or `null` value clears it.
2. Write the caller's row and return the stored values.
3. Keep values out of logs and error messages.
4. Register the router, regenerate the client, and update the contract.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`, `uv run python scripts/export_openapi.py --check`; the checks of `packages/api-client/README.md`
- **Expected verification outcomes:** Tests cover every limit and the value just outside it, clearing a value, unknown fields, no token, and errors without values.

## Security and Data Impact

- **Data / Auth / Storage:** Validation of personal health data; owner-only through RLS.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS`
