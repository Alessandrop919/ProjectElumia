# TASK-0044: External Activity Detail and Merged Activity History Endpoints

- **ID:** `TASK-0044`
- **Tracking Issue:** `#73`
- **Parent User Story:** `US-0014` (`#68`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0043`

## Technical Objective

Implement `getExternalActivity` and `listActivityHistory` of Sections 2.7 and 2.8 of [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md), extracting the session hydration of `list_workouts` into a shared helper without behavior change. Covers `AC-9`, `AC-11`, `AC-13`, `AC-15`, `AC-17`.

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`, `apps/api/README.md`, `apps/api/src/api/routers/workouts.py` (`list_workouts` and its hydration), `apps/api/src/api/schemas/workouts.py`, `apps/api/src/api/schemas/health.py`, `apps/api/tests/test_workouts.py`, [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) (Sections 2.7, 2.8, 6)
- **Files to create / modify:**
  - Create `apps/api/src/api/routers/activity_history.py`
  - Modify `apps/api/src/api/routers/workouts.py` (extraction only)
  - Modify `apps/api/src/api/schemas/health.py`
  - Modify `apps/api/src/api/main.py`
  - Create `apps/api/tests/test_activity_history.py`
- **Files NOT to touch:** `apps/api/src/api/health/**`, `supabase/**`, `packages/**`, `apps/mobile/**`; the `listWorkouts` and `getWorkoutSummary` contracts

## Execution Plan

1. Extract the hydration helper from `list_workouts`; existing workout tests must pass unmodified.
2. Add `ExternalActivityResponse`, the discriminated union item, and the detail endpoint (`404` for another user's record).
3. Implement the `UNION ALL` query with order `occurred_at DESC, id DESC`, `total`, paging, and `session_type` handling.
4. Add tests.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs` (from `apps/api/`, local Supabase stack running; report any skip), `uv run python scripts/export_openapi.py --check` (drift expected until TASK-0045; report it as such, not as passed)
- **Expected verification outcomes:**
  - Existing workout tests pass unmodified.
  - Ordering across both kinds and tie-break; paging boundaries at `offset`/`limit`/`has_more`; non-`all` filters return only Elumia sessions.
  - Summary, streak, and personal records unchanged with imported data; `404` for another user's record; payload not returned.

## Security and Data Impact

- **Data / Auth / Storage:** Read endpoints under the RLS transaction dependency; `Mandatory Deep` review for the extraction of shared code.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** The extraction could change workout history output; covered by existing tests.
- **Rollback strategy:** Revert the helper extraction and remove the new files.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (Mandatory Deep; no blocking findings; 1 optional perf note).
