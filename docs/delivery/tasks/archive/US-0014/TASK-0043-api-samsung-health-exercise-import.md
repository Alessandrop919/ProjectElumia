# TASK-0043: Samsung Health Exercise Import Endpoint: Streaming Body Cap, Consent Check & Idempotent Upsert

- **ID:** `TASK-0043`
- **Tracking Issue:** `#72`
- **Parent User Story:** `US-0014` (`#68`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0041, TASK-0042`

## Technical Objective

Implement `importSamsungHealthExercises` of Sections 2.2 and 2.6 of [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) on top of the parser and the consent endpoints. Covers `AC-1` (`403`), `AC-5` to `AC-8`, `AC-15`.

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`, `apps/api/README.md`, `apps/api/src/api/db/session.py`, `apps/api/src/api/auth/dependencies.py`, `apps/api/src/api/routers/health.py`, `apps/api/src/api/schemas/health.py`, `apps/api/src/api/health/samsung_exercise_csv.py`, `apps/api/tests/test_health_consent.py`, [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) (Sections 2.2, 2.6, 6)
- **Files to create / modify:**
  - Modify `apps/api/src/api/routers/health.py`
  - Modify `apps/api/src/api/schemas/health.py`
  - Create `apps/api/tests/test_health_import.py`
- **Files NOT to touch:** `apps/api/src/api/health/samsung_exercise_csv.py` (fix parser defects in a follow-up task), `apps/api/src/api/routers/workouts.py`, `supabase/**`, `packages/**`, `apps/mobile/**`

## Execution Plan

1. Add the `text/csv` request body (declared with `openapi_extra`), authenticate without `AuthenticatedDb`, stream the body with the 5 MiB cap, and open the RLS transaction afterwards with the same pool helper.
2. Check consent first (`403 health_consent_required`), parse, then run the batched upsert of Section 2.6 with the `update_time` guard, the projections upsert, and the import-state upsert in one transaction.
3. Map database errors to a generic `500` raised `from None`.
4. Add tests, measure the 20,000-row synthetic import time, and record it in Section 6 of the design; run the real-export check once locally and record only counts and formats.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs` (from `apps/api/`, local Supabase stack running; report any skip), `uv run python scripts/export_openapi.py --check` (drift expected until TASK-0045; report it as such, not as passed)
- **Expected verification outcomes:**
  - `403` without consent and nothing parsed; `422` at 5 MiB + 1 byte and at 20,001 rows; no DB connection held while the body is read.
  - Added/updated/unchanged counts on re-import; an older export leaves newer rows untouched; re-import keeps an existing `files` key.
  - A forced constraint violation leaves no cell value in the log or the response; error bodies contain no cell values.
  - Synthetic 20,000-row import within 10 s locally; another user's data untouched.

## Security and Data Impact

- **Data / Auth / Storage:** Writes sensitive health data from an untrusted upload; `Mandatory Deep` review. Nothing from the export is committed, logged, or quoted.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Upsert guard errors could downgrade or duplicate data; the time budget could be missed at the cap.
- **Rollback strategy:** Revert the three files; imported rows can be removed with `deleteHealthData`.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (round 2, Mandatory Deep; round 1 Should-fix: import/delete race, flaky timing test, guard NULL/equality tests - resolved).
