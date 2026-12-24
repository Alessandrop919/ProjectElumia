# TASK-0121: API: Briefing Targets on the Profile Endpoints

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0121`
- **Tracking Issue:** `#192`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0118`
- **Size estimate:** `2 files / ~50 lines`

## Technical Objective

Return and accept `weekly_workout_target` and `daily_step_target` in `GET /v1/me` and `PUT /v1/me/profile` (`AC-1`, `AC-3`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 2.1 (lines 177–180) and Files row 2 (line 458)
  - `apps/api/tests/test_me_endpoints.py` (`_StoredProfile`, `_FakeCursor`)
- **Files to create / modify:**
  - Modify `apps/api/src/api/schemas/profile.py`
  - Modify `apps/api/src/api/routers/me.py`
  - Tests: extend `apps/api/tests/test_me_endpoints.py` and `apps/api/tests/test_rls_integration.py`
- **Files NOT to touch:** `supabase/**`, `packages/api-client/**`, other routers.

## Execution Plan

1. Add both fields to the response (with defaults), the request (strict bounded integers), and `_OPTIONAL_NON_NULL_FIELDS`.
2. Extend both SQL statements after the existing columns, their parameters, and `_row_to_profile`.
3. Update the test fakes; add API, isolation, and check-constraint tests.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs` (report skipped RLS tests), from `apps/api/`; `uv run python scripts/export_openapi.py --check` reports drift until `TASK-0127`: report it, do not commit the export.
- **Expected verification outcomes:**
  - Defaults `4` and `8000`; `1`, `14`, `1000`, and `50000` accepted; `0`, `15`, `999`, `50001`, `null`, and booleans return `422`.
  - An omitted target keeps its stored value.
  - RLS integration: one user cannot read or change another's targets; PostgreSQL rejects out-of-range values for both checks.

## Security and Data Impact

- **Data / Auth / Storage:** validated writes to the user's own profile under RLS; uses the approved `S1` columns.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** wrong positional order in the upsert parameters or returned row; covered by distinct values per field.
- **Rollback strategy:** revert both files.

## Review

- [x] Independent review verdict: `PASS` (round 1, no findings).
