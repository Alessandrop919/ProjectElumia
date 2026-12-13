# TASK-0016: Replace `accent_color` with `dark_theme` and `light_theme` in `app.profiles`

- **ID:** `TASK-0016`
- **Tracking Issue:** `#25`
- **Parent User Story:** `US-0003` (`#24`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `supabase`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Evolve `app.profiles` via a new SQL migration so appearance persistence stores `dark_theme` (default `'umbra'`, 5 approved Dark Space Themes) and `light_theme` (default `'aphelion'`, 5 approved Light Space Themes) instead of the obsolete color-named `accent_color` column, while keeping `theme_mode`, `avatar_url`, `elumia_api`, and `FORCE ROW LEVEL SECURITY` unchanged.

## File Scope

- **Files to read before starting:** `AGENTS.md`, `supabase/README.md`, `supabase/migrations/20261202000001_create_app_profiles_and_rls.sql`, `supabase/migrations/20261213000001_add_profile_avatar_and_theme.sql`, `supabase/seed.sql`, `docs/designs/DESIGN_SYSTEM.md`
- **Files to create / modify:**
  - Create `supabase/migrations/<timestamp>_replace_accent_color_with_space_themes.sql`
  - Modify `supabase/seed.sql` (only if it references `accent_color`)
- **Files NOT to touch:** `apps/api/**`, `packages/api-client/**`, `apps/mobile/**`, historical migration files (`20261202000001_*`, `20261213000001_*`), `supabase/.temp/**`

## Execution Plan

1. Inspect `supabase/migrations/20261213000001_add_profile_avatar_and_theme.sql` and `supabase/seed.sql` to verify existing constraints and seed references.
2. Create a new forward-only migration `supabase/migrations/<timestamp>_replace_accent_color_with_space_themes.sql` that:
   - Adds `dark_theme TEXT NOT NULL DEFAULT 'umbra'` and `light_theme TEXT NOT NULL DEFAULT 'aphelion'` to `app.profiles`.
   - Adds `profiles_dark_theme_check CHECK (dark_theme IN ('umbra', 'betelgeuse', 'cassiopeia', 'europa', 'kepler'))`.
   - Adds `profiles_light_theme_check CHECK (light_theme IN ('aphelion', 'solstice', 'lyra', 'aurora', 'ares'))`.
   - Drops `profiles_accent_color_check` and column `accent_color` (`DROP CONSTRAINT IF EXISTS`, `DROP COLUMN IF EXISTS`).
   - Preserves `theme_mode`, `avatar_url`, triggers, grants for `elumia_api` (`NOINHERIT NOBYPASSRLS`), and `FORCE ROW LEVEL SECURITY`.
3. Update `supabase/seed.sql` if it explicitly inserts or references `accent_color`.
4. Verify the migration applies cleanly on local Supabase (`supabase db reset` if local stack is running; otherwise document exact verification status truthfully).

## Verification and Test Plan

- **Commands to run:** `supabase db reset` (when local Supabase Docker stack is running) and SQL schema/constraint inspection on `app.profiles`.
- **Expected verification outcomes:** Clean migration application with zero errors; `app.profiles` contains `theme_mode`, `dark_theme` (`'umbra'` default), `light_theme` (`'aphelion'` default), enforces both `CHECK` constraints, has no `accent_color` column, and retains `FORCE ROW LEVEL SECURITY` (`US-0003` AC-1).

## Security and Data Impact

- **Data / Auth / Storage:** Modifies `app.profiles` columns and `CHECK` constraints; does not weaken RLS policies, role grants, or `avatar_url` DiceBear validation. No secrets or `.env` files touched.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Existing local/dev rows lose their prior `accent_color` value and receive `'umbra'` / `'aphelion'` defaults (acceptable because color-named presets are deprecated by `DESIGN_SYSTEM.md`).
- **Rollback strategy:** Revert the uncommitted migration file and run `supabase db reset` locally prior to commit.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- `[x]` Independent review completed: `PASS` (isolated Deep/`pro` review; zero blocking findings).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md) (PostgreSQL `app.profiles` schema evolution approved on `2026-12-13`).
