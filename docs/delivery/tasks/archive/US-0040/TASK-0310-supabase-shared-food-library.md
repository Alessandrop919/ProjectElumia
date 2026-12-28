# TASK-0310: Supabase: shared food library table

- **ID:** `TASK-0310`
- **Tracking Issue:** `#459`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `supabase`
- **Dependencies:** `TASK-0309`
- **Size estimate:** `2 files / ~150 lines`
- **Planned PR:** 1/4

## Technical Objective

Create the shared library table and its protected write path exactly as `ADR-0005` states (AC-3, AC-4).

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `supabase/AGENTS.md`; `ADR-0005` (schema and write path); `supabase/README.md`; `supabase/migrations/20261220000001_create_nutrition_core_schema_and_rls.sql` (nutrient checks, barcode index); `supabase/migrations/20261214000001_create_workouts_schema_and_rls.sql` (function and grants pattern)
- **Files to create / modify:** `supabase/migrations/<timestamp>_create_shared_food_library.sql` (new), `supabase/README.md`; tests `apps/api/tests/test_rls_integration_nutrition.py`
- **Files NOT to touch:** existing migrations, `config.jsonc`, `seed.sql`, `apps/api/src/`, `apps/mobile/`

## Execution Plan

1. Create the table with one row per food code, nutrient checks equal to the diary, photo address check, and download time.
2. Enable and force RLS: signed-in users read, nobody writes directly.
3. Add the write path with `SET search_path = ''` and the smallest grants.
4. Add the tests and update the contract.

## Verification and Test Plan

- **Commands to run:** `pnpm exec supabase db reset`; from `apps/api/`: `uv run pytest -rs`. `pgTAP` is not configured
- **Expected verification outcomes:** With two users: both read the same row; direct insert, update, and delete fail; anonymous and `elumia_api` access fail; invalid nutrients and photo hosts are rejected.

## Security and Data Impact

- **Data / Auth / Storage:** New shared table with RLS. Needs the user's approval through `ADR-0005`. Contains no user data and no reference to who added a food.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the migration changes the schema; apply it to a hosted database only through the user.
- **Rollback strategy:** the migration header states the `DROP` statements; dropping deletes only the data of the new table.

## Review

- [x] Independent review verdict: `PASS` (Round 1; zero findings)
