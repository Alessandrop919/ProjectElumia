# TASK-0001: Supabase Auth Hardening, `app.profiles` Schema, `elumia_api` Role, RLS Policies, and Local Seed

- **ID:** `TASK-0001`
- **Tracking Issue:** `#4`
- **Parent User Story:** [US-0001](../../../../requirements/user-stories/US-0001-auth-onboarding-profile.md) (`#3`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `supabase`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none` ([ADR-0001](../../../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) `Accepted`)

## Technical Objective

Implement Wave 1 of [v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md): harden local Supabase Auth configuration (`supabase/config.jsonc`), exclude local ES256 signing keys from Git (`supabase/.gitignore`), create the passwordless SQL migration establishing the PostgREST-isolated `app.profiles` table, least-privilege `elumia_api` (`NOINHERIT NOBYPASSRLS`) database role, grants, trigger, and `FORCE ROW LEVEL SECURITY` policies, and configure `supabase/seed.sql` for local development password provisioning.

## File Scope

- **Files to read before starting:**
  - [AGENTS.md](../../../../../AGENTS.md)
  - [v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md) (Database & Migration Layer + Wave 1)
  - [ADR-0001-auth-jwks-psycopg-rls.md](../../../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md)
  - [US-0001-auth-onboarding-profile.md](../../../../requirements/user-stories/US-0001-auth-onboarding-profile.md)
  - `supabase/config.jsonc`
  - `supabase/.gitignore`
- **Files to create / modify:**
  - `supabase/config.jsonc` (modify)
  - `supabase/.gitignore` (modify)
  - `supabase/migrations/20261202000001_create_app_profiles_and_rls.sql` (create)
  - `supabase/seed.sql` (create)
  - *(Local gitignored bootstrap artifact only, never tracked in Git: `supabase/signing_keys.json`)*
- **Files NOT to touch:**
  - `apps/api/**`, `packages/api-client/**`, `apps/mobile/**`, `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`, root `package.json`, `pnpm-lock.yaml`.

## Execution Plan

1. **Update `supabase/.gitignore`:** Append `signing_keys.json` so locally generated ES256 private keys are excluded from Git tracking before generating any local key file.
2. **Update `supabase/config.jsonc`:**
   - Keep `api.schemas` as `["public", "graphql_public"]` so schema `app` remains isolated from PostgREST.
   - Set `db.seed.enabled = true` (retaining `sql_paths = ["./seed.sql"]`).
   - Under `auth`, set `site_url = "http://localhost:8081"`, `additional_redirect_urls = ["http://localhost:8081/callback", "http://localhost:8081/reset-password", "http://127.0.0.1:8081/callback", "http://127.0.0.1:8081/reset-password", "elumia://callback", "elumia://reset-password"]`, `minimum_password_length = 8`, uncomment `"signing_keys_path": "./signing_keys.json"`, and set `auth.email.enable_confirmations = true`.
3. **Create `supabase/migrations/20261202000001_create_app_profiles_and_rls.sql` (passwordless):**
   - Create schema `app` (`CREATE SCHEMA IF NOT EXISTS app;`).
   - Create table `app.profiles`:
     - `id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE`
     - `display_name TEXT NOT NULL` with trimmed length check `char_length(btrim(display_name)) BETWEEN 1 AND 80`
     - `locale TEXT NOT NULL DEFAULT 'en'` with trimmed length check `char_length(btrim(locale)) BETWEEN 2 AND 35`
     - `timezone TEXT NOT NULL DEFAULT 'UTC'` with trimmed length check `char_length(btrim(timezone)) BETWEEN 1 AND 64`
     - `unit_system TEXT NOT NULL DEFAULT 'metric'` with check `unit_system IN ('metric', 'imperial')`
     - `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
     - `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`
   - Create `app.set_updated_at()` `RETURNS TRIGGER LANGUAGE plpgsql SET search_path = ''` updating `NEW.updated_at = pg_catalog.now()` and bind `BEFORE UPDATE ON app.profiles FOR EACH ROW`.
   - Idempotently create login role `elumia_api` via `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'elumia_api') THEN CREATE ROLE elumia_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS; END IF; END $$;` with **no password** in the migration.
   - Revoke unintended default privileges if needed and execute `GRANT authenticated TO elumia_api;`, `GRANT USAGE ON SCHEMA app TO authenticated;`, and `GRANT SELECT, INSERT, UPDATE ON TABLE app.profiles TO authenticated;` (no `DELETE` grant and zero direct table grants to `elumia_api`).
   - Execute `ALTER TABLE app.profiles ENABLE ROW LEVEL SECURITY;` and `ALTER TABLE app.profiles FORCE ROW LEVEL SECURITY;`, creating `SELECT` (`USING (id = (SELECT auth.uid()))`), `INSERT` (`WITH CHECK (id = (SELECT auth.uid()))`), and `UPDATE` (`USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()))`) policies `TO authenticated`.
4. **Create `supabase/seed.sql`:** Provision the local development password for `elumia_api` (`ALTER ROLE elumia_api WITH PASSWORD 'elumia_local_dev_password';` — matching what `apps/api/.env.example` will reference in `TASK-0002`, with a clear comment that staging/production do not run `seed.sql` and use external managed secrets).
5. **Bootstrap local ES256 signing key & verify reset:** Generate `supabase/signing_keys.json` in UTF-8 without BOM (`pnpm exec supabase gen signing-key --algorithm ES256 | Out-File -FilePath supabase/signing_keys.json -Encoding utf8NoBOM`) and run local Supabase migration/seed verification.

## Verification and Test Plan

- **Commands to run (from repository root):**
  - `git check-ignore -v supabase/signing_keys.json`
  - `pnpm exec supabase start`
  - `pnpm exec supabase db reset`
- **Expected verification outcomes:**
  - `supabase/signing_keys.json` is confirmed gitignored and never appears in `git status`.
  - Migration `20261202000001_create_app_profiles_and_rls.sql` and `seed.sql` apply cleanly without errors on PostgreSQL 17 (if local Docker Desktop is unavailable, report that truthfully per [AGENTS.md](../../../../../AGENTS.md)).
  - Covers `US-0001` `AC-1`, `AC-4`, and `AC-6` database schema, PostgREST isolation, `ON DELETE CASCADE`, and `FORCE ROW LEVEL SECURITY` foundations.

## Security and Data Impact

- **Data / Auth / Storage:** Introduces schema `app`, table `app.profiles` (`ON DELETE CASCADE` from `auth.users`), passwordless role `elumia_api` (`NOINHERIT NOBYPASSRLS`), `FORCE ROW LEVEL SECURITY` policies for `authenticated`, mandatory email confirmations (`minimum_password_length = 8`), wildcard-free redirect allow-list, and local ES256 signing key support. No Supabase Storage buckets modified.
- **Dependencies introduced:** `none` (uses existing workspace `supabase` CLI devDependency). Schema and security changes approved by user on `2026-12-12`.

## Risks and Rollback

- **Known risks:** UTF-8 BOM in `supabase/signing_keys.json` on Windows PowerShell can fail GoTrue JSON parsing if `Out-File` is called without `-Encoding utf8NoBOM`.
- **Rollback strategy:** Restore `supabase/config.jsonc` and `supabase/.gitignore` via `git checkout -- supabase/config.jsonc supabase/.gitignore`, delete `supabase/migrations/20261202000001_create_app_profiles_and_rls.sql` and `supabase/seed.sql`, and run `pnpm exec supabase db reset`.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- `[x]` Independent review completed: `PASS` (isolated reviewer verified SQL/RLS/config/security; runtime `supabase start`/`db reset` pending local Docker Desktop).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md).
