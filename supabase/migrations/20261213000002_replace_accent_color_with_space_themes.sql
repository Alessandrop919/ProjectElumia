-- US-0003 (TASK-0016 / DESIGN_SYSTEM):
-- Replaces the obsolete color-named `accent_color` column on `app.profiles` with
-- `dark_theme` (default 'umbra') and `light_theme` (default 'aphelion') aligned to
-- the approved Elumia Space Theme catalog.
-- Adding NOT NULL columns with constant defaults in PostgreSQL 17 populates any
-- existing rows metadata-only without firing the `BEFORE UPDATE` trigger, preserving
-- historical `updated_at` timestamps.
-- Existing `theme_mode`, `avatar_url`, triggers, `authenticated` grants, `elumia_api`
-- (NOINHERIT NOBYPASSRLS), RLS policies, and FORCE ROW LEVEL SECURITY remain unchanged.
-- Passwordless.

ALTER TABLE app.profiles
    ADD COLUMN IF NOT EXISTS dark_theme TEXT NOT NULL DEFAULT 'umbra',
    ADD COLUMN IF NOT EXISTS light_theme TEXT NOT NULL DEFAULT 'aphelion';

ALTER TABLE app.profiles
    ADD CONSTRAINT profiles_dark_theme_check
    CHECK (dark_theme IN ('umbra', 'betelgeuse', 'cassiopeia', 'europa', 'kepler'));

ALTER TABLE app.profiles
    ADD CONSTRAINT profiles_light_theme_check
    CHECK (light_theme IN ('aphelion', 'solstice', 'lyra', 'aurora', 'ares'));

ALTER TABLE app.profiles
    DROP CONSTRAINT IF EXISTS profiles_accent_color_check,
    DROP COLUMN IF EXISTS accent_color;
