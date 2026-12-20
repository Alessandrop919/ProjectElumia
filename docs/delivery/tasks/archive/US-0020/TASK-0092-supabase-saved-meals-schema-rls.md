# TASK-0092: Supabase: Saved Meals Schema & FORCE RLS (saved_meals, saved_meal_items)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0092`
- **Tracking Issue:** `#146`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `supabase`
- **Dependencies:** `TASK-0091`
- **Size estimate:** `1 file / ~160 lines`

## Technical Objective

Create the additive, passwordless PostgreSQL 17 migration for `app.saved_meals` and `app.saved_meal_items` with inline `per 100g` snapshot columns, composite owner FKs (`ON DELETE CASCADE` to `app.saved_meals` and `ON DELETE SET NULL (custom_food_id)` to `app.custom_foods`), `item_order` `0..29` uniqueness, and owner-only `ENABLE` + `FORCE ROW LEVEL SECURITY` policies (`AC-1`, `AC-5`, `AC-6`, `AC-8`, `AC-9`).

## File Scope

- **Files to read before starting:**
  - [supabase/AGENTS.md](../../../../../supabase/AGENTS.md)
  - [supabase/README.md](../../../../../supabase/README.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 1 (`1.1` Saved Meals tables, `1.2` FORCE RLS & grants, `1.3` rollback; lines 332–459)
- **Files to create / modify:**
  - Create `supabase/migrations/20261220000002_create_saved_meals_schema_and_rls.sql`
- **Files NOT to touch:** `supabase/migrations/20261220000001_create_nutrition_core_schema_and_rls.sql`, `supabase/config.jsonc`, `supabase/seed.sql`, `apps/**`, `packages/**`.

## Execution Plan

1. Define `app.saved_meals` (unique `(id, user_id)` and case-insensitive trimmed `(user_id, lower(btrim(name)))`, `updated_at` trigger) and `app.saved_meal_items` (composite owner FKs, `item_order BETWEEN 0 AND 29`, provenance/macro/quantity `CHECK` constraints, and RLS/FK indexes) per Section 1.1.
2. Revoke all privileges from `PUBLIC, anon, authenticated, elumia_api`, grant `SELECT, INSERT, UPDATE, DELETE` to `authenticated` on both tables (including `UPDATE` on `saved_meal_items` so `ON DELETE SET NULL (custom_food_id)` succeeds under `FORCE RLS`), and add `(SELECT auth.uid())` owner policies.
3. Verify clean application via `supabase db reset` and existing API test suite.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm exec supabase start`
  - `pnpm exec supabase db reset`
  - `uv run --directory apps/api pytest -rs`
- **Expected verification outcomes:** Clean `supabase db reset` with zero errors; all 5 nutrition tables exist in `app` with `FORCE RLS` enabled and zero seeded rows (`pgTAP` under `supabase/tests/` is unconfigured and reported truthfully; nutrition RLS integration tests are added in `TASK-0098`).

## Security and Data Impact

- **Data / Auth / Storage:** Adds two `app.*` tables excluded from PostgREST with `ON DELETE CASCADE` to `auth.users(id)` and owner-only `FORCE ROW LEVEL SECURITY` (approved by human gate on `2026-12-19`).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Omitting `UPDATE` grant/policy on `app.saved_meal_items` could break `ON DELETE SET NULL (custom_food_id)` when a user deletes a referenced Custom Food under `FORCE RLS`.
- **Rollback strategy:** `DROP TABLE app.saved_meal_items, app.saved_meals;`.

## Review

- [x] Independent review verdict: `PASS` (0 Must/Should fix).
