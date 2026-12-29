# TASK-0329: Supabase: private body data table

- **ID:** `TASK-0329`
- **Tracking Issue:** `#478`
- **Parent User Story:** `US-0042` (`#446`)
- **Status:** `Done`
- **Area / Workspace:** `supabase`
- **Dependencies:** `TASK-0328`
- **Size estimate:** `2 files / ~110 lines`
- **Planned PR:** 1/3

## Technical Objective

Create the body data table, with at most one row per user, exactly as the design states (AC-1 to AC-4).

Story: [US-0042](../../../../requirements/user-stories/US-0042-body-data-suggested-targets.md).

## File Scope

- **Files to read before starting:** `supabase/AGENTS.md`; `docs/designs/features/us-0042-body-data.md` (schema); `supabase/README.md`; `supabase/migrations/20261220000001_create_nutrition_core_schema_and_rls.sql` (`nutrition_targets` pattern)
- **Files to create / modify:** `supabase/migrations/<timestamp>_create_body_data.sql` (new), `supabase/README.md`; tests `apps/api/tests/test_rls_integration_body.py` (new)
- **Files NOT to touch:** existing migrations, `config.jsonc`, `seed.sql`, `apps/api/src/`, `apps/mobile/`

## Execution Plan

1. Create the table with nullable values, range checks, and `ON DELETE CASCADE` from the user.
2. Enable and force owner-only RLS with the smallest grants.
3. Add the tests and update the contract.

## Verification and Test Plan

- **Commands to run:** `pnpm exec supabase db reset`; from `apps/api/`: `uv run pytest -rs`. `pgTAP` is not configured
- **Expected verification outcomes:** With two users: each reads, changes, and deletes only their own row. Values out of range fail. Deleting the user deletes the row.

## Security and Data Impact

- **Data / Auth / Storage:** Personal health data. New private table with owner-only RLS; needs the user's approval through the design.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the migration changes the schema; apply it to a hosted database only through the user.
- **Rollback strategy:** the migration header states the `DROP` statements; dropping deletes only the data of the new table.

## Review

- [x] Independent review verdict: `PASS` (Round 1; 0 `Must fix`, 0 `Should fix`, 2 `Nice to have`)
