# TASK-0050: Supabase: app.health_archive_imports Table (Import Generation), FORCE RLS & Integration Tests

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0050`
- **Tracking Issue:** `#83`
- **Parent User Story:** `US-0019` (`#82`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `supabase`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Create the additive table `app.health_archive_imports` exactly as specified in Section 6.2 of [us-0019-full-health-data-archive.md](../../../../designs/features/us-0019-full-health-data-archive.md) (decision `S1`, approved by the user on 2026-12-17), with owner-only `FORCE` RLS and grants to `authenticated` as for `app.health_data_imports`. Covers `AC-11`.

**Execution hold:** the user asked to stop before the migration is written. Do not start this task without an explicit go-ahead.

## File Scope

- **Files to read before starting:** `supabase/AGENTS.md`, `supabase/README.md`, `supabase/migrations/20261217000001_create_health_data_archive.sql` (RLS, grants, `app.health_data_imports` pattern), `apps/api/tests/test_rls_integration.py`, [us-0019-full-health-data-archive.md](../../../../designs/features/us-0019-full-health-data-archive.md) (Section 6.2)
- **Files to create / modify:**
  - Create `supabase/migrations/<timestamp>_create_health_archive_imports.sql`
  - Create or extend an RLS integration test under `apps/api/tests/` (same pattern as the US-0014 tests)
- **Files NOT to touch:** `apps/api/src/**`, `apps/mobile/**`, `packages/**`, any other table

## Execution Plan

1. Write the migration: `user_id` primary key with `ON DELETE CASCADE`, `generation UUID NOT NULL`, `started_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
2. Enable and `FORCE` RLS with owner-only policies and the same grants as `app.health_data_imports`.
3. Add RLS tests, run `supabase db reset`, then the checks below.

## Verification and Test Plan

- **Commands to run:** `pnpm exec supabase db reset`; from `apps/api/`: `uv run pytest -rs`, `uv run ruff check`
- **Expected verification outcomes:** the owner reads and writes only their own row; another user and `anon` see nothing and cannot write; deleting the `auth.users` row cascades; a second row for the same user is refused by the primary key.

## Security and Data Impact

- **Data / Auth / Storage:** new table with `FORCE` RLS. The schema change is **pre-approved** by the user (AGENTS.md Human Approval 4) for exactly the Section 6.2 definition; any deviation needs a new approval.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** grants or policies diverging from `app.health_data_imports`.
- **Rollback strategy:** revert the migration and test before commit; `supabase db reset` restores the local schema.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (no blocking findings; one comment reworded).
