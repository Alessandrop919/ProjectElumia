# TASK-0042: Health Consent, Integration Status & Delete-All Endpoints

- **ID:** `TASK-0042`
- **Tracking Issue:** `#71`
- **Parent User Story:** `US-0014` (`#68`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0040`

## Technical Objective

Implement `getSamsungHealthIntegration`, `acceptHealthConsent`, and `deleteHealthData` of Section 2.1 of [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) with their schemas. Covers the API side of `AC-1` to `AC-3`, `AC-14`, `AC-15`.

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`, `apps/api/README.md`, `apps/api/src/api/routers/workout_templates.py`, `apps/api/src/api/schemas/workout_templates.py`, `apps/api/src/api/schemas/errors.py`, `apps/api/src/api/main.py`, `apps/api/tests/conftest.py`, `apps/api/tests/test_workout_templates.py`, [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) (Sections 2.1 and 6)
- **Files to create / modify:**
  - Create `apps/api/src/api/routers/health.py`
  - Create `apps/api/src/api/schemas/health.py`
  - Create `apps/api/tests/test_health_consent.py`
  - Modify `apps/api/src/api/main.py` (register the router)
- **Files NOT to touch:** `apps/api/src/api/routers/workouts.py`, `apps/api/src/api/health/**`, `supabase/**`, `packages/**`, `apps/mobile/**`

## Execution Plan

1. Add response schemas for the three operations.
2. Implement idempotent consent (`INSERT ... ON CONFLICT DO NOTHING` then read), the status query with the External Activity count, and delete-all in one transaction that keeps consent.
3. Add tests.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs` (from `apps/api/`, local Supabase stack running; report any skip), `uv run python scripts/export_openapi.py --check` (drift expected until TASK-0045; report it as such, not as passed)
- **Expected verification outcomes:**
  - Consent twice keeps the first `consented_at`; status for a user with no consent, consent only, and imported data.
  - Delete removes records, projections, and import state but keeps consent and workouts.
  - Another user's data is never read, counted, or deleted; unauthenticated calls return `401`.

## Security and Data Impact

- **Data / Auth / Storage:** New authenticated endpoints under the existing RLS transaction dependency; `Mandatory Deep` review (API trust boundary, health data).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Delete scoped wrongly could affect another user; RLS and an explicit cross-user test cover it.
- **Rollback strategy:** Remove the new files and revert `main.py`.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (Mandatory Deep; no blocking findings; comment placement nit applied).
