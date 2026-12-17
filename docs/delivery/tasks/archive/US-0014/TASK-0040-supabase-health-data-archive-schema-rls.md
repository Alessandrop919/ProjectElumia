# TASK-0040: Create Health Data Archive Tables (Consents, Records, External Activities, Imports), FORCE RLS & Integration Tests

- **ID:** `TASK-0040`
- **Tracking Issue:** `#69`
- **Parent User Story:** `US-0014` (`#68`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `supabase`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Implement Section 1 of [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) as one additive migration and cover it in the RLS integration suite. Database level of `AC-1`, `AC-6`, `AC-14`, `AC-15`. Schema and RLS are approved (decision `P2`, Section 1 only).

## File Scope

- **Files to read before starting:** `supabase/AGENTS.md`, `supabase/README.md`, `supabase/migrations/20261216000002_create_workout_templates.sql`, `apps/api/AGENTS.md`, `apps/api/tests/conftest.py`, `apps/api/tests/test_rls_integration.py`, [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) (Sections 1 and 6)
- **Files to create / modify:**
  - Create `supabase/migrations/20261217000001_create_health_data_archive.sql` (next free timestamp if a later migration is merged first)
  - Modify `apps/api/tests/test_rls_integration.py`
- **Files NOT to touch:** existing files in `supabase/migrations/`, `supabase/config.jsonc`, `supabase/seed.sql`, `apps/api/src/**`, `apps/mobile/**`, `packages/**`

## Execution Plan

1. Create the four tables with named constraints, the `updated_at` trigger on `health_records`, and the index (Sections 1.1 to 1.4).
2. Revoke privileges, enable and force RLS, and add grants and policies, including the consent `EXISTS` check in `health_records` `WITH CHECK` (Section 1.5).
3. Add the integration tests listed below.

## Verification and Test Plan

- **Commands to run:** `pnpm exec supabase db reset` (repository root), then `uv run pytest -rs` (from `apps/api/`; report any skip). `pgTAP` is not configured; state it.
- **Expected verification outcomes:**
  - Per table: owner access and cross-user denial.
  - `health_records` insert and update rejected without consent; accepted with consent.
  - Composite foreign key rejects an `external_activities` row pointing at another user's record.
  - Unique key blocks a duplicate `(user, source, channel, data_type, source_record_id)`; `end_at < start_at` rejected; `channel` and `source` `CHECK`s reject other values.
  - No `UPDATE`/`DELETE` grant on consents; account deletion cascades to all four tables.

## Security and Data Impact

- **Data / Auth / Storage:** New tables with `FORCE` RLS holding sensitive health data; `Mandatory Deep` review. Passwordless, additive migration; rollback in Section 1.7.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** A missing consent `EXISTS` check or owner binding would expose or accept health data across users.
- **Rollback strategy:** Drop the four tables in the order of Section 1.7 before any import has run; after that the drop permanently deletes imported data.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (round 2, Mandatory Deep; round 1 payload CHECK gap fixed with IS NOT DISTINCT FROM).
