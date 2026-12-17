# supabase (`supabase`)

## Overview

Supabase workspace providing PostgreSQL 17, Supabase Auth (PKCE + `ES256` JWKS), and Supabase Storage (unused; manual binary uploads deferred) for `ProjectElumia`. Governs the `app.profiles`, Workouts Core (`app.exercises`, `app.workout_sessions`, `app.workout_sets`), and Workout Templates (`app.workout_templates`, `app.workout_template_sets`) persistence and RLS boundary per [ADR-0001](../docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md), [DESIGN_SYSTEM.md](../docs/designs/DESIGN_SYSTEM.md), the [US-0004 design](../docs/designs/features/us-0004-workouts-core.md), and the [US-0005 design](../docs/designs/features/us-0005-workout-templates.md). Area rules live in [AGENTS.md](./AGENTS.md) and root [../AGENTS.md](../AGENTS.md).

## Interface

- `[config.jsonc]` — Local CLI config (`project_id = "ProjectElumia"`): PostgREST on `54321` exposing only `["public", "graphql_public"]` (`app` excluded); PostgreSQL 17 on `54322` (`migrations` & `seed.sql` enabled); Studio on `54323`, Mailpit on `54324`; Auth on `site_url = "http://localhost:8081"`, redirect allowlist (`localhost:8081`, `127.0.0.1:8081`, `elumia://` for `callback` and `reset-password`), `signing_keys_path = "./signing_keys.json"`, `minimum_password_length = 8`, `email.enable_confirmations = true`, anonymous sign-ins disabled.
- `[migrations/20261202000001_create_app_profiles_and_rls.sql]` — Passwordless migration creating schema `app`, `app.profiles` (`id` PK -> `auth.users(id) ON DELETE CASCADE`, base profile columns + `CHECK`s), `app.set_updated_at()` (`SET search_path = ''`) trigger `set_app_profiles_updated_at`, least-privilege role `elumia_api` (`NOINHERIT NOBYPASSRLS`) granted membership in `authenticated` (`SELECT, INSERT, UPDATE` granted only to `authenticated`), and `ENABLE` + `FORCE ROW LEVEL SECURITY` policies scoped to `id = (SELECT auth.uid())`.
- `[migrations/20261213000001_add_profile_avatar_and_theme.sql]` — Passwordless additive migration adding `avatar_url TEXT NOT NULL` (deterministic salted SHA-256 DiceBear backfill with `set_app_profiles_updated_at` temporarily disabled inside the transaction to preserve `updated_at`, no static `DEFAULT`), `theme_mode TEXT NOT NULL DEFAULT 'system'`, and `CHECK` constraints (`profiles_avatar_url_dicebear_check`, `profiles_theme_mode_check`).
- `[migrations/20261213000002_replace_accent_color_with_space_themes.sql]` — Passwordless migration adding `dark_theme` (`'umbra'` default) and `light_theme` (`'aphelion'` default) with Space Theme `CHECK` constraints (`profiles_dark_theme_check`, `profiles_light_theme_check`) per [DESIGN_SYSTEM.md](../docs/designs/DESIGN_SYSTEM.md), and dropping the superseded V1.1 `accent_color` column metadata-only without firing `set_app_profiles_updated_at`.
- `[migrations/20261214000001_create_workouts_schema_and_rls.sql]` — Passwordless migration creating, with `ENABLE` + `FORCE ROW LEVEL SECURITY`, `authenticated`-only `SELECT, INSERT, UPDATE, DELETE` grants, and `CHECK`/index coverage:
  - `app.exercises` — global catalog rows (`user_id IS NULL`, unique kebab-case `slug`) and custom rows (`user_id` set, no `slug`, name unique per user case-insensitively).
  - `app.workout_sessions` — user-owned sessions (`title`, `performed_at`, optional `duration_seconds` and `notes`).
  - `app.workout_sets` — ordered `strength` (`reps`, optional `weight_kg`) or `cardio` (`duration_seconds`, optional `distance_km`) sets with optional `rpe`; composite FK `(session_id, user_id)` cascades from the session, `exercise_id` is `ON DELETE RESTRICT`.
  - `app.cascade_delete_user_exercise_sets()` — `SECURITY DEFINER` trigger function (`SET search_path = ''`, no `EXECUTE` for client roles) that lets `auth.users` deletion remove custom exercises and their sets despite `RESTRICT`.
- `[migrations/20261214000002_seed_standard_exercises.sql]` — Idempotent seed of the 45 standard catalog exercises (35 strength, 10 cardio).
- `[migrations/20261216000001_restrict_workout_sets_exercise_ownership.sql]` — Recreates the `app.workout_sets` `INSERT`/`UPDATE` policies so a set can reference only a catalog exercise or one owned by the caller (the foreign key alone bypasses RLS).
- `[migrations/20261216000002_create_workout_templates.sql]` — Passwordless migration creating, with `ENABLE` + `FORCE ROW LEVEL SECURITY` and `authenticated`-only grants:
  - `app.workout_templates` — user-owned templates (`name` 1–80 chars, unique per user case-insensitively on `lower(btrim(name))`, `updated_at` trigger `set_app_workout_templates_updated_at`); `SELECT, INSERT, UPDATE, DELETE` with owner-only policies.
  - `app.workout_template_sets` — ordered target rows (`entry_order` 0–199, `set_number` 1–100) holding either a strength repetition target (`target_reps_min`, optional greater `target_reps_max`) or a cardio `target_duration_seconds` / `target_distance_km`, never both; composite FK `(template_id, user_id)` cascades from the template, `exercise_id` is `ON DELETE RESTRICT`. Only `SELECT, INSERT, DELETE` are granted (edits replace all sets), and the `INSERT` policy allows only a catalog or caller-owned exercise.
  - `app.workout_sessions.template_id` — nullable origin reference through the composite FK `(template_id, user_id)` with `ON DELETE SET NULL (template_id)`, plus partial index `workout_sessions_template_performed_idx`.
  - `app.cascade_delete_user_exercise_sets()` — recreated so `auth.users` deletion also removes the deleted user's `app.workout_template_sets` rows that reference their custom exercises.
- `[seed.sql]` — Local-only seed provisioning `elumia_api`'s local dev password (never run in staging/production).
- `[.gitignore]` — Excludes `.branches`, `.temp`, `signing_keys.json`, and `.env.*`.

## Invariants

- **PostgREST isolation:** `app` stays excluded from `config.jsonc` `api.schemas`; clients never query `app.*` tables directly via PostgREST.
- **Fail-closed RLS & least privilege:** `elumia_api` has `NOINHERIT NOBYPASSRLS` and zero direct table grants; queries fail with `InsufficientPrivilege` unless executed inside a transaction setting JWT claims and running `SET LOCAL ROLE authenticated`.
- **Workouts RLS:** catalog exercises are readable by every authenticated user and writable by none; custom exercises, sessions, and sets are readable and writable only by their owner; a set can reference only a catalog or caller-owned exercise.
- **Templates RLS:** templates and their sets are readable and writable only by their owner; a template set can reference only a catalog or caller-owned exercise, and a session can reference only a template owned by the same user. Deleting a template keeps its sessions (`template_id` becomes `NULL`); a custom exercise used by a template cannot be deleted directly.
- **Governance & secrets:** All `migrations/*.sql` stay passwordless; schema/RLS/Auth changes require explicit human approval and `Mandatory Deep` review per [AGENTS.md](./AGENTS.md) and [../AGENTS.md](../AGENTS.md).

## Side Effects

- `pnpm exec supabase start` and `pnpm exec supabase db reset` run local Docker containers (`127.0.0.1:54321–54324`), apply `migrations/*.sql`, and execute `seed.sql`.

## Verification

Ensure the fresh-clone ES256 `signing_keys.json` bootstrap in root [../README.md](../README.md) is done first, then run from repo root:
- `pnpm exec supabase start`
- `pnpm exec supabase db reset`
- From `apps/api/`: `uv run pytest -rs` (verifies RLS, `CHECK` constraints, backfill, trigger, fail-closed role, cascade deletes, Workouts exercise/session/set isolation, and Workout Templates isolation, ownership, constraints, template deletion, and account deletion via `test_rls_integration.py`).
- **Deferred:** `supabase/tests/` (`pgTAP`) is not yet configured; state this truthfully in verification reports.
