# supabase (`supabase`)

## Overview

Supabase workspace for the `ProjectElumia` monorepo, providing local and cloud PostgreSQL 17, Supabase Auth (email/password with PKCE and asymmetric `ES256` JWKS), and Supabase Storage (unused; manual binary avatar uploads remain deferred). Governs the V1 identity and `app.profiles` persistence boundary (extended in V1.1 with `avatar_url` and `theme_mode`, and evolved in `US-0003` to `dark_theme` and `light_theme`) defined in [../docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md](../docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md), [../docs/designs/features/v1-1-app-shell-avatar-theme.md](../docs/designs/features/v1-1-app-shell-avatar-theme.md), [../docs/designs/DESIGN_SYSTEM.md](../docs/designs/DESIGN_SYSTEM.md), and root [../AGENTS.md](../AGENTS.md).

## Interface

- `[config.jsonc:project_id="ProjectElumia"]` — Local Supabase CLI configuration:
  - **API / PostgREST (`api`):** port `54321`, `schemas = ["public", "graphql_public"]`, `extra_search_path = ["public", "extensions"]` (`app` is intentionally excluded from PostgREST exposure).
  - **Database (`db`):** PostgreSQL `17` on port `54322` (`shadow_port = 54320`), `migrations.enabled = true`, `seed.enabled = true` (`seed.sql_paths = ["./seed.sql"]`).
  - **Studio & Local Mail (`studio`, `local_smtp`):** Supabase Studio on port `54323`, local Mailpit SMTP web UI on port `54324`.
  - **Auth (`auth`):** `site_url = "http://localhost:8081"`, `additional_redirect_urls` allow-listing `http://localhost:8081/{callback,reset-password}`, `http://127.0.0.1:8081/{callback,reset-password}`, and `elumia://{callback,reset-password}`; `signing_keys_path = "./signing_keys.json"`; `minimum_password_length = 8`; `enable_anonymous_sign_ins = false`; `enable_refresh_token_rotation = true`; `email.enable_confirmations = true`.
- `[migrations/20261202000001_create_app_profiles_and_rls.sql]` — Passwordless SQL migration creating:
  - Schema `app` and table `app.profiles` (`id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`, `display_name`, `locale`, `timezone`, `unit_system`, `created_at`, `updated_at` with `CHECK` constraints).
  - Trigger function `app.set_updated_at()` (`SET search_path = ''`) and `BEFORE UPDATE` trigger `set_app_profiles_updated_at` on `app.profiles`.
  - Least-privilege login role `elumia_api` (`LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`) with `GRANT authenticated TO elumia_api`, `USAGE` on `app`, and `SELECT, INSERT, UPDATE` on `app.profiles` granted only to `authenticated` (all privileges revoked from `PUBLIC`, `anon`, and `elumia_api`).
  - `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` on `app.profiles` with policies `profiles_select_own`, `profiles_insert_own`, and `profiles_update_own` scoped to `authenticated` via `id = (SELECT auth.uid())`.
- `[migrations/20261213000001_add_profile_avatar_and_theme.sql]` — Passwordless additive V1.1 SQL migration extending `app.profiles` with:
  - `avatar_url TEXT NOT NULL` (added nullable, populated for pre-existing rows via deterministic salted SHA-256 backfill `'https://api.dicebear.com/9.x/bottts-neutral/png?seed=' || substr(encode(sha256(convert_to('elumia-avatar-v1:' || id::text, 'UTF8')), 'hex'), 1, 16) || '&size=128'` using PostgreSQL 17 core `pg_catalog` functions, then altered to `SET NOT NULL` with **no static table `DEFAULT`** so every `INSERT` must supply a per-user seeded URL).
  - `theme_mode TEXT NOT NULL DEFAULT 'system'` (plus the initial V1.1 color-preset column later superseded by `20261213000002_replace_accent_color_with_space_themes.sql`).
  - Temporary `DISABLE TRIGGER set_app_profiles_updated_at` / `ENABLE TRIGGER set_app_profiles_updated_at` around the backfill `UPDATE` inside the same transaction so historical `updated_at` timestamps are preserved.
  - Named `CHECK` constraints `profiles_avatar_url_dicebear_check` (`char_length(avatar_url) <= 200` and regex `^https://api\.dicebear\.com/9\.x/(bottts-neutral|lorelei|pixel-art|thumbs|shapes|identicon)/png\?seed=[A-Za-z0-9_-]{1,64}&size=128$`) and `profiles_theme_mode_check` (`theme_mode IN ('system', 'light', 'dark')`), while keeping existing `authenticated` grants, `elumia_api`, RLS policies, and `FORCE ROW LEVEL SECURITY` intact.
- `[migrations/20261213000002_replace_accent_color_with_space_themes.sql]` — Passwordless `US-0003` SQL migration evolving `app.profiles` to the Space Theme catalog:
  - Adds `dark_theme TEXT NOT NULL DEFAULT 'umbra'` with `CHECK` constraint `profiles_dark_theme_check` (`dark_theme IN ('umbra', 'betelgeuse', 'cassiopeia', 'europa', 'kepler')`).
  - Adds `light_theme TEXT NOT NULL DEFAULT 'aphelion'` with `CHECK` constraint `profiles_light_theme_check` (`light_theme IN ('aphelion', 'solstice', 'lyra', 'aurora', 'ares')`).
  - Drops the superseded V1.1 color-preset column and its `CHECK` constraint metadata-only in PostgreSQL 17 without firing `set_app_profiles_updated_at`, while keeping `theme_mode`, `avatar_url`, triggers, `authenticated` grants, `elumia_api` (`NOINHERIT NOBYPASSRLS`), RLS policies, and `FORCE ROW LEVEL SECURITY` unchanged.
- `[seed.sql]` — Local development seed only; sets the local password for `elumia_api`. Staging and production do not execute `seed.sql` and provision the role password via managed secrets.
- `[.gitignore]` — Excludes `.branches`, `.temp`, `signing_keys.json`, and local `.env.*` files from version control.

## Invariants

- **PostgREST schema isolation:** `app` must remain excluded from `[config.jsonc:api.schemas]`; client applications never query `app.profiles` directly via PostgREST and must go through `apps/api/`.
- **Fail-closed RLS & least privilege:** `elumia_api` has `NOINHERIT NOBYPASSRLS` and zero direct grants on `app.profiles`; queries fail with `InsufficientPrivilege` unless executed inside a transaction that sets `request.jwt.claims` / `request.jwt.claim.sub` and runs `SET LOCAL ROLE authenticated`.
- **No secrets in Git or migrations:** `migrations/*.sql` remain strictly passwordless; `signing_keys.json` and `.temp/` are gitignored and must never be committed, printed, or exposed (`[../AGENTS.md]`).
- **Human approval gate:** modifying PostgreSQL schemas, RLS policies, or Supabase Auth/Storage settings requires explicit human approval (`[../AGENTS.md]`).
- **Profile media & Space Theme scope boundary:** `app.profiles.avatar_url` stores validated DiceBear `9.x` PNG URLs (`profiles_avatar_url_dicebear_check`) alongside `theme_mode` (`'system' | 'light' | 'dark'`), `dark_theme` (`'umbra' | 'betelgeuse' | 'cassiopeia' | 'europa' | 'kepler'`), and `light_theme` (`'aphelion' | 'solstice' | 'lyra' | 'aurora' | 'ares'`); manual binary avatar uploads and Supabase Storage buckets/policies remain deferred.

## Side Effects

- Running `pnpm exec supabase start` and `pnpm exec supabase db reset` starts local Docker containers (`127.0.0.1:54321–54324`), applies `migrations/*.sql`, and executes `seed.sql` against local PostgreSQL.

## Verification

- **Fresh-clone ES256 signing key bootstrap** (UTF-8 without BOM, from repo root):
  - PowerShell: `pnpm exec supabase gen signing-key --algorithm ES256 | Out-File -FilePath supabase/signing_keys.json -Encoding utf8NoBOM`
  - POSIX: `pnpm exec supabase gen signing-key --algorithm ES256 > supabase/signing_keys.json`
- **Local stack & migration verification** (from repo root):
  - `pnpm exec supabase start`
  - `pnpm exec supabase db reset`
- **RLS, `CHECK` constraints, backfill, trigger, fail-closed role, and cascade-delete integration tests:** executed via `uv run pytest -rs` in `apps/api/` (`apps/api/tests/test_rls_integration.py`) when local Supabase PostgreSQL (`127.0.0.1:54322`) is reachable.
- **Deferred SQL tests:** `supabase/tests/` (`pgTAP`) is not configured yet; state this truthfully in verification reports.
