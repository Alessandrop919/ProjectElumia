# TASK-0263: Supabase: version the health data consent

- **ID:** `TASK-0263`
- **Tracking Issue:** `#390`
- **Parent User Story:** `US-0037` (`#388`)
- **Status:** `Done`
- **Area / Workspace:** `supabase`
- **Dependencies:** `TASK-0262`
- **Size estimate:** `2 files / ~60 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

Add a consent version to `app.health_data_consents`, key it by `(user_id, version)`, and require version 2 in the `INSERT` and `UPDATE` policies of `app.health_records` (AC-2, AC-5, AC-7).

## File Scope

- **Files to read before starting:** `supabase/AGENTS.md`; [US-0037](../../../../requirements/user-stories/US-0037-health-consent-versioning.md) Acceptance Criteria and Dependencies; `supabase/migrations/20261217000001_create_health_data_archive.sql` (consent table, grants, policies); `supabase/README.md` (health data sections); `apps/api/tests/test_rls_integration_health.py`
- **Files to create / modify:** `supabase/migrations/20261226000001_version_health_data_consents.sql` (new), `supabase/README.md`; tests `apps/api/tests/test_rls_integration_health.py`, `apps/api/tests/rls_helpers.py`
- **Files NOT to touch:** applied migrations, `apps/api/src/`, grants (stay `SELECT, INSERT`)

## Execution Plan

1. Add `version SMALLINT NOT NULL DEFAULT 1 CHECK (version >= 1)`, then drop the default.
2. Change the primary key to `(user_id, version)`.
3. Recreate the two `health_records` policies with `version >= 2`; write the rollback note.
4. Add RLS tests (version 1 only is rejected, version 2 passes, another user's rows are hidden) and insert a version in the helpers.
5. Update the README contract.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`, on a freshly reset local database: `uv run pytest -rs tests/test_rls_integration_health.py tests/test_rls_integration_insights.py tests/test_rls_integration_nutrition.py`; `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** RLS tests pass and are not skipped. API consent tests that go through the old insert fail until `TASK-0264`.

## Security and Data Impact

- **Data / Auth / Storage:** schema and RLS change, approved by the user on 2026-12-26.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** The old `ON CONFLICT (user_id)` insert fails on the new key, so this ships in the same PR as `TASK-0264`.
- **Rollback strategy:** Restore the one-column primary key (keeping one row per user), drop `version`, and recreate the previous policies, as written in the migration header.

## Review

- [x] Independent review verdict: `PASS` (round 1; no blocking findings, one Nice to have resolved).
