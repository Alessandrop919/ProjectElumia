# TASK-0091: Supabase: Nutrition Core Schema & FORCE RLS (Targets, Custom Foods, Diary Entries)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0091`
- **Tracking Issue:** `#145`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `supabase`
- **Dependencies:** `none`
- **Size estimate:** `1 file / ~230 lines`

## Technical Objective

Create the additive, passwordless PostgreSQL 17 migration for the core nutrition tables (`app.nutrition_targets`, `app.custom_foods`, `app.nutrition_diary_entries`), their `CHECK` constraints, canonical `12 <-> 13` barcode unique index, composite owner FK `(custom_food_id, user_id) ON DELETE SET NULL (custom_food_id)`, `updated_at` triggers, and owner-only `ENABLE` + `FORCE ROW LEVEL SECURITY` policies with zero pre-populated food rows (`AC-1`, `AC-2`, `AC-4`, `AC-5`, `AC-6`).

## File Scope

- **Files to read before starting:**
  - [supabase/AGENTS.md](../../../../../supabase/AGENTS.md)
  - [supabase/README.md](../../../../../supabase/README.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 1 (`1.1` core tables, `1.2` FORCE RLS & grants, `1.3` rollback; lines 142–331 and 430–459)
- **Files to create / modify:**
  - Create `supabase/migrations/20261220000001_create_nutrition_core_schema_and_rls.sql`
- **Files NOT to touch:** `supabase/config.jsonc`, `supabase/seed.sql`, existing migrations, `apps/**`, `packages/**`.

## Execution Plan

1. Define `app.nutrition_targets`, `app.custom_foods`, and `app.nutrition_diary_entries` matching Section 1.1 of the approved design (`D2`, `D3`, `D4`), including `custom_foods_user_name_brand_uq`, `custom_foods_user_canonical_barcode_uq`, diary date/slot/provenance/macro `CHECK` constraints, and `app.set_updated_at()` triggers.
2. Add `REVOKE ALL` from `PUBLIC, anon, authenticated, elumia_api`, grant `SELECT, INSERT, UPDATE, DELETE` to `authenticated`, enable `ENABLE` + `FORCE ROW LEVEL SECURITY`, and add `(SELECT auth.uid())` InitPlan owner policies on all three tables.
3. Verify clean migration application and zero seeded nutrition rows on local Supabase.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm exec supabase start`
  - `pnpm exec supabase db reset`
  - `uv run --directory apps/api pytest -rs`
- **Expected verification outcomes:** `supabase db reset` applies cleanly with zero errors and zero pre-populated rows in `app.custom_foods` / `app.nutrition_diary_entries` (`AC-4`); existing API/RLS tests do not regress (`pgTAP` under `supabase/tests/` is unconfigured and must be reported truthfully; new nutrition RLS integration tests run in `TASK-0098`).

## Security and Data Impact

- **Data / Auth / Storage:** Adds three `app.*` tables excluded from PostgREST with `ON DELETE CASCADE` to `auth.users(id)`, `ON DELETE SET NULL (custom_food_id)`, and owner-only `FORCE ROW LEVEL SECURITY` (approved by human gate on `2026-12-19`).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Requiring `custom_food_id IS NOT NULL` on `source_type = 'custom'` would break `ON DELETE SET NULL (custom_food_id)` on Custom Food deletion; follow Section 1.1 provenance constraint verbatim.
- **Rollback strategy:** `DROP TABLE app.nutrition_diary_entries, app.custom_foods, app.nutrition_targets;` (affects nutrition tables only).

## Review

- [x] Independent review verdict: `PASS` (0 Must/Should fix; Nice to have: codify manual RLS/FK smoke checks in TASK-0098).
