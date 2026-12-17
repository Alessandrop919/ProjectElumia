# TASK-0032: FastAPI Session Origin Template, Duplicate Origin Copy & Template-Aware Exercise Usage

- **ID:** `TASK-0032`
- **Tracking Issue:** `#52`
- **Parent User Story:** `US-0005` (`#49`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0031`

## Technical Objective

Implement Sections 2.6 and 2.7 of [us-0005-workout-templates.md](../../../../designs/features/us-0005-workout-templates.md): the session origin reference and exercise protection that also considers templates. Covers `AC-14`, `AC-15`, `D1`, and `D3`.

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`, `apps/api/src/api/routers/workouts.py`, `apps/api/src/api/routers/exercises.py`, `apps/api/src/api/schemas/workouts.py`, `apps/api/tests/test_workouts.py`, `apps/api/tests/test_exercises.py`, `apps/api/tests/test_rls_integration.py`, `docs/designs/features/us-0005-workout-templates.md` (Sections 2.6, 2.7, and 6)
- **Files to create / modify:**
  - Modify `apps/api/src/api/routers/workouts.py`
  - Modify `apps/api/src/api/routers/exercises.py`
  - Modify `apps/api/src/api/schemas/workouts.py`
  - Modify `apps/api/tests/test_workouts.py`
  - Modify `apps/api/tests/test_exercises.py`
  - Modify `apps/api/tests/test_rls_integration.py`
- **Files NOT to touch:** `apps/api/src/api/routers/workout_templates.py`, `supabase/**`, `packages/**`, `apps/mobile/**`

## Execution Plan

1. Add `WorkoutSessionCreateRequest` with the optional `template_id`, used by `POST` only, and add `template_id` to `WorkoutSessionDetailResponse`.
2. Resolve the origin on create with `FOR KEY SHARE`, saving without an origin when no row is returned (`D3`).
3. Copy the origin on duplicate, locking the template before the source session (`D1`).
4. Include `app.workout_template_sets` in both `is_in_use` projections and in the modality check, and update both conflict messages.
5. Add unit and integration tests.

## Verification and Test Plan

- **Commands to run:**
  - `uv run ruff check` (from `apps/api/`)
  - `uv run pytest -rs` (from `apps/api/`, local Supabase stack running; report any skip)
- **Expected verification outcomes:**
  - Create with a valid, deleted, and foreign origin: the last two save with `template_id = null` and are indistinguishable.
  - `PUT` rejects `template_id` with `422` and keeps the stored origin.
  - Duplicate copies the origin; duplicating while the template is being deleted neither deadlocks nor fails.
  - A custom exercise used only by a template reports `is_in_use = true` and returns `409` on deletion and on modality change.
  - `uv run python scripts/export_openapi.py --check` is expected to report drift until `TASK-0033`; report it as such, not as passed.

## Security and Data Impact

- **Data / Auth / Storage:** Accepts a client-supplied reference: ownership is enforced by RLS on lookup and by the composite foreign key. API trust boundary, so `Mandatory Deep` review.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Locking the source session before the template can deadlock with template deletion.
- **Rollback strategy:** Revert the modified files. `template_id` is nullable, so the previous API keeps working on the new schema.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `approved` (Deep, isolated context, 2026-12-17; no findings).
