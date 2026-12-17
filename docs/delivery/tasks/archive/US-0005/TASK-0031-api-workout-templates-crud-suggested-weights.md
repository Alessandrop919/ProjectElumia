# TASK-0031: FastAPI /v1/workout-templates CRUD, Suggested Weights, Template Limit & Tests

- **ID:** `TASK-0031`
- **Tracking Issue:** `#51`
- **Parent User Story:** `US-0005` (`#49`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0030`

## Technical Objective

Implement the five template operations, derived suggested weights, and write rules of Sections 2.1 to 2.5 of [us-0005-workout-templates.md](../../../../designs/features/us-0005-workout-templates.md). Covers the API side of `AC-1` to `AC-5`, `AC-8` (list order and last use), and `AC-12`.

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`, `apps/api/README.md`, `apps/api/src/api/main.py`, `apps/api/src/api/routers/workouts.py`, `apps/api/src/api/routers/exercises.py`, `apps/api/src/api/schemas/workouts.py`, `apps/api/src/api/schemas/errors.py`, `apps/api/tests/conftest.py`, `apps/api/tests/test_workouts.py`, `apps/api/tests/test_rls_integration.py`, `docs/designs/features/us-0005-workout-templates.md` (Sections 2.1 to 2.5 and 6)
- **Files to create / modify:**
  - Create `apps/api/src/api/routers/workout_templates.py`
  - Create `apps/api/src/api/routers/exercise_references.py`
  - Create `apps/api/src/api/schemas/workout_templates.py`
  - Create `apps/api/tests/test_workout_templates.py`
  - Modify `apps/api/src/api/main.py` (register the router)
  - Modify `apps/api/src/api/routers/workouts.py` (only to use the extracted exercise checks)
  - Modify `apps/api/tests/test_rls_integration.py`
- **Files NOT to touch:** `apps/api/src/api/routers/exercises.py` and `apps/api/src/api/schemas/workouts.py` (`TASK-0032`), `supabase/**`, `packages/**`, `apps/mobile/**`

## Execution Plan

1. Extract exercise resolution and `FOR KEY SHARE` locking from `_resolve_and_validate_sets` into `exercise_references.py`. Session behavior and error payloads stay the same.
2. Add the request and response schemas with the validation of Sections 2.2 and 2.3.
3. Implement the list, create, get, update, and delete operations, including the advisory lock for the limit and the `409` mapping for duplicate names (Section 2.5).
4. Implement suggested weights: the query and the occurrence matching of Section 2.4.
5. Add unit and integration tests.

## Verification and Test Plan

- **Commands to run:**
  - `uv run ruff check` (from `apps/api/`)
  - `uv run pytest -rs` (from `apps/api/`, local Supabase stack running; report any skip)
- **Expected verification outcomes:**
  - Existing session tests pass unmodified.
  - Validation: `max = min` is stored as `NULL`, zero distance becomes `null`, 200 sets accepted and 201 rejected, mixed or missing targets and modality mismatches return `422` with the documented `loc`.
  - Duplicate name returns `409`; another user's template returns `404`; list order follows Section 2.3.
  - Suggestions: no history, fewer and more sets, repeated exercise (the example in Section 2.4), missing weight, and a latest session from another origin.
  - Integration: concurrent creation at the limit yields one success and one `409`; template creation concurrent with deletion of its custom exercise stays consistent.
  - `uv run python scripts/export_openapi.py --check` is expected to report drift until `TASK-0033`; report it as such, not as passed.

## Security and Data Impact

- **Data / Auth / Storage:** New authenticated endpoints: strict Pydantic validation, existing transaction dependency with RLS, no schema change. API trust boundary, so `Mandatory Deep` review.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** The extraction could change lock order or error payloads for sessions; a wrong match rule could shift suggestions between blocks.
- **Rollback strategy:** Remove the new files and revert `main.py`, `workouts.py`, and the integration tests.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `approved` (Deep, isolated context, 2026-12-17; no blocking findings, 1 pre-existing non-blocking note in `#51`).
