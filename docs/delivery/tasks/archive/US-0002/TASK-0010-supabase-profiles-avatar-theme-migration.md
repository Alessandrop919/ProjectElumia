# TASK-0010: Additive `app.profiles` Migration for `avatar_url`, `theme_mode`, and `accent_color`

- **ID:** `TASK-0010`
- **Tracking Issue:** `#16`
- **Parent User Story:** [US-0002](../../../../requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`#15`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `supabase`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none` ([ADR-0001](../../../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) `Accepted`, [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md) `Approved`)

## Technical Objective

Implement Wave 1 of [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md): create the additive, passwordless PostgreSQL 17 SQL migration extending `app.profiles` with `avatar_url`, `theme_mode`, and `accent_color`, performing a deterministic PII-free SHA-256 backfill for any pre-existing rows (without mutating historical `updated_at` timestamps), enforcing strict named `CHECK` constraints, and preserving `elumia_api` (`NOINHERIT NOBYPASSRLS`) and `FORCE ROW LEVEL SECURITY`.

## File Scope

- **Files to read before starting:**
  - [AGENTS.md](../../../../../AGENTS.md)
  - `supabase/README.md`
  - [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md) (Database & Migration Layer + Wave 1)
  - [ADR-0001-auth-jwks-psycopg-rls.md](../../../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md)
  - [US-0002-app-shell-avatar-theme.md](../../../../requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`AC-3`, `AC-4`, `AC-5`, `AC-6`)
  - `supabase/migrations/20261202000001_create_app_profiles_and_rls.sql`
  - `supabase/config.jsonc`
- **Files to create / modify:**
  - `supabase/migrations/20261213000001_add_profile_avatar_and_theme.sql` (create)
- **Files NOT to touch:**
  - `supabase/migrations/20261202000001_create_app_profiles_and_rls.sql`, `supabase/config.jsonc`, `supabase/seed.sql`, `apps/api/**`, `packages/api-client/**`, `apps/mobile/**`, `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`.

## Execution Plan

1. **Create `supabase/migrations/20261213000001_add_profile_avatar_and_theme.sql` (passwordless):**
   - Add `avatar_url TEXT`, `theme_mode TEXT NOT NULL DEFAULT 'system'`, and `accent_color TEXT NOT NULL DEFAULT 'indigo'` to `app.profiles`.
   - Temporarily disable user trigger `set_app_profiles_updated_at` (`ALTER TABLE app.profiles DISABLE TRIGGER set_app_profiles_updated_at;`), backfill `avatar_url` deterministically for any pre-existing rows where `avatar_url IS NULL` using PostgreSQL 17 core `pg_catalog.sha256` (`'https://api.dicebear.com/9.x/bottts-neutral/png?seed=' || pg_catalog.substr(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to('elumia-avatar-v1:' || id::text, 'UTF8')), 'hex'), 1, 16) || '&size=128'`), and immediately re-enable `set_app_profiles_updated_at` (`ALTER TABLE app.profiles ENABLE TRIGGER set_app_profiles_updated_at;`) so historical `updated_at` timestamps are preserved.
   - Enforce `ALTER TABLE app.profiles ALTER COLUMN avatar_url SET NOT NULL;` (intentionally leaving no static table `DEFAULT` on `avatar_url` so every new `INSERT` must supply a per-user seeded URL).
   - Add named `CHECK` constraints on `app.profiles`:
     - `profiles_avatar_url_dicebear_check`: `char_length(avatar_url) <= 200 AND avatar_url ~ '^https://api\.dicebear\.com/9\.x/(bottts-neutral|lorelei|pixel-art|thumbs|shapes|identicon)/png\?seed=[A-Za-z0-9_-]{1,64}&size=128$'`
     - `profiles_theme_mode_check`: `theme_mode IN ('system', 'light', 'dark')`
     - `profiles_accent_color_check`: `accent_color IN ('indigo', 'emerald', 'ocean', 'amber', 'rose', 'violet')`
2. **Verify local Supabase migration reset & RLS posture:**
   - Ensure `supabase/signing_keys.json` exists locally if bootstrapping from scratch (confirmed gitignored), run `pnpm exec supabase start` (if not already running) and `pnpm exec supabase db reset`, and verify clean application of both migrations and `seed.sql` (note: `apps/api` `pytest` RLS tests run in `TASK-0011` once `_UPSERT_PROFILE_SQL` supplies `avatar_url`).

## Verification and Test Plan

- **Commands to run (from repository root):**
  - `pnpm exec supabase start`
  - `pnpm exec supabase db reset`
- **Expected verification outcomes:**
  - Both `20261202000001_create_app_profiles_and_rls.sql` and `20261213000001_add_profile_avatar_and_theme.sql` plus `seed.sql` apply cleanly on PostgreSQL 17 with zero SQL errors (if local Docker Desktop is unavailable, report that truthfully per [AGENTS.md](../../../../../AGENTS.md)).
  - Covers `US-0002` `AC-3`, `AC-4`, `AC-5`, and `AC-6` database schema, deterministic backfill, defense-in-depth `CHECK` constraints, and `FORCE ROW LEVEL SECURITY` foundations.

## Security and Data Impact

- **Data / Auth / Storage:** Extends `app.profiles` in PostgREST-isolated schema `app` with `avatar_url`, `theme_mode`, and `accent_color`, guarded by regex/enum `CHECK` constraints and existing `FORCE ROW LEVEL SECURITY` policies (`profiles_select_own`, `profiles_insert_own`, `profiles_update_own` for `authenticated` via `elumia_api` `NOINHERIT NOBYPASSRLS`). Salted SHA-256 backfill avoids exposing raw `auth.users(id)` UUIDs in external DiceBear URLs. No Supabase Auth or Storage configuration modified.
- **Dependencies introduced:** `none` (uses PostgreSQL 17 built-in `pg_catalog.sha256`). Schema migration explicitly approved by user on `2026-12-13`.

## Risks and Rollback

- **Known risks:** Any syntax mismatch between the backfill URL format and `profiles_avatar_url_dicebear_check` would fail `ALTER TABLE ... ADD CONSTRAINT` when rows exist; verify exact 16-char lowercase hex seed + `&size=128` alignment.
- **Rollback strategy:** Delete `supabase/migrations/20261213000001_add_profile_avatar_and_theme.sql` and run `pnpm exec supabase db reset`.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion (pending final Human Gate: commit / push / PR).
- `[x]` Independent review completed: `APPROVED` (2026-12-13, isolated Deep-tier reviewer; 0 blocking findings; non-blocking notes: mixed `ADD COLUMN IF NOT EXISTS` vs plain `ADD CONSTRAINT` is harmless under the migration ledger; migration must not ship ahead of `TASK-0011` because the V1 upsert omits `avatar_url`; `supabase/README.md` contract update tracked in `TASK-0015`).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md) (`2026-12-13`).
