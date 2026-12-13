# Supabase & PostgreSQL Agent Instructions (`supabase/AGENTS.md`)

This file specializes the root [AGENTS.md](../AGENTS.md) for `supabase/` without overriding repository-wide rules (English-only standard, human approval gates, security, documentation boundaries, and Git constraints). If any conflict arises, stop and ask the user for resolution before editing files.

> **Human Gate & Review Tier:** Any modification to PostgreSQL schemas, migrations, RLS policies, or Supabase Auth/Storage configuration requires **explicit human approval** per root [AGENTS.md](../AGENTS.md) and is a **`Mandatory Deep`** review scope per [MODEL_ROUTING.md](../docs/operations/MODEL_ROUTING.md).

## Commands

Run from the repository root (plus `apps/api/` for RLS integration tests):

```bash
pnpm exec supabase start      # start local Supabase stack (ports 54321-54324)
pnpm exec supabase db reset   # apply all migrations/*.sql and local seed.sql cleanly
```

Then verify RLS, `CHECK` constraints, triggers, fail-closed roles, and cascade deletes from `apps/api/`:

```bash
uv run pytest -rs
```

- `supabase/tests/` (`pgTAP`) is **not yet configured**; always state that truthfully in verification reports rather than implying SQL unit tests ran.

## Schema, RLS & Postgres Best-Practice Checklist

Follow [ADR-0001](../docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) and [supabase/README.md](README.md):

1. **PostgREST schema isolation:** keep `app` excluded from `config.jsonc` (`api.schemas`). Clients must never query `app.*` directly via PostgREST; all application data access goes through `apps/api/`.
2. **Mandatory RLS + `FORCE`:** every table in `app` (or storing user data) must enable both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`, with explicit least-privilege policies for `authenticated` only. Revoke privileges from `PUBLIC`, `anon`, and `elumia_api`.
3. **No unintended `USING (true)`:** every RLS policy must explicitly bind ownership or authorization; never leave permissive `USING (true)` or `WITH CHECK (true)` rules on user tables.
4. **InitPlan-friendly `auth.uid()`:** wrap `auth.uid()` as `(SELECT auth.uid())` inside RLS policies so PostgreSQL evaluates it once per statement instead of per row.
5. **Indexes on FKs & RLS columns:** add indexes on foreign keys and columns filtered by RLS policies whenever they are not already covered by the `PRIMARY KEY`.
6. **Fail-closed API role:** preserve `elumia_api` as `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS` with zero direct table grants.
7. **Safe, passwordless migrations:**
   - Never put passwords, tokens, or `service_role` keys in `migrations/*.sql` (`seed.sql` is local-only).
   - Prefer additive, backward-compatible migrations; document rollback strategy before any destructive change.
   - Set `SET search_path = ''` on trigger and SQL functions.
   - When backfilling existing rows, preserve historical `updated_at` timestamps if a `BEFORE UPDATE` trigger would otherwise overwrite them.
8. **Secrets & gitignored files:** never read to expose, print, or commit `signing_keys.json`, `.temp/`, or `.env.*`.
