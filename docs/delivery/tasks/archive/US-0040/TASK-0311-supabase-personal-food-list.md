# TASK-0311: Supabase: personal food list table

- **ID:** `TASK-0311`
- **Tracking Issue:** `#460`
- **Parent User Story:** `US-0040` (`#444`)
- **Status:** `Done`
- **Area / Workspace:** `supabase`
- **Dependencies:** `TASK-0310`
- **Size estimate:** `2 files / ~130 lines`
- **Planned PR:** 1/4

## Technical Objective

Create the private list of the library foods a user has scanned or used, keyed by user and food code, and fill it from existing diary entries and Saved Meals (AC-4, AC-8).

Story: [US-0040](../../../../requirements/user-stories/US-0040-shared-food-library-photos.md).

## File Scope

- **Files to read before starting:** `supabase/AGENTS.md`; `ADR-0005` (personal list); `supabase/README.md`; `supabase/migrations/20261220000002_create_saved_meals_schema_and_rls.sql`
- **Files to create / modify:** `supabase/migrations/<timestamp>_create_personal_food_list.sql` (new), `supabase/README.md`; tests `apps/api/tests/test_rls_integration_nutrition.py`
- **Files NOT to touch:** existing migrations, `config.jsonc`, `seed.sql`, `apps/api/src/`, `apps/mobile/`

## Execution Plan

1. Create the table with owner-only RLS, `FORCE`, `ON DELETE CASCADE` from the user, and the time of last use. The code needs no library row.
2. Insert one row per user and code found in diary entries and Saved Meals. Copy no nutrition value and nothing into the library.
3. Add the tests and update the contract.

## Verification and Test Plan

- **Commands to run:** `pnpm exec supabase db reset`; from `apps/api/`: `uv run pytest -rs`. `pgTAP` is not configured
- **Expected verification outcomes:** With two users: each sees and changes only their own list. The backfill gives one row per user and code, and the library stays empty.

## Security and Data Impact

- **Data / Auth / Storage:** New private table with owner-only RLS. Needs the user's approval through `ADR-0005`.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the migration changes the schema; apply it to a hosted database only through the user.
- **Rollback strategy:** the migration header states the `DROP` statements; dropping deletes only the data of the new table.

## Review

- [x] Independent review verdict: `PASS` (Round 1; zero findings)
