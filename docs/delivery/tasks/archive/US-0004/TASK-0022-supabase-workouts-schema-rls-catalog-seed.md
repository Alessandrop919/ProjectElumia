# TASK-0022: Create `app.exercises`, `app.workout_sessions`, `app.workout_sets` Schema, `FORCE RLS` & 45-Exercise Catalog Seed

- **ID:** `TASK-0022`
- **Tracking Issue:** `#35`
- **Parent User Story:** `US-0004` (`#34`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `supabase`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Introduce two additive, passwordless PostgreSQL 17 migrations implementing Section 1 of [us-0004-workouts-core.md](../../../../designs/features/us-0004-workouts-core.md): the `app.exercises`, `app.workout_sessions`, and `app.workout_sets` tables with modality `CHECK` constraints, indexes, `app.set_updated_at()` triggers, `ENABLE` + `FORCE ROW LEVEL SECURITY` least-privilege policies, and an idempotent seed of the 45 curated standard catalog exercises (`US-0004` AC-1).

## File Scope

- **Files to read before starting:** `supabase/AGENTS.md`, `supabase/README.md`, `supabase/migrations/20261202000001_create_app_profiles_and_rls.sql`, `docs/designs/features/us-0004-workouts-core.md` (Section 1), `docs/requirements/user-stories/US-0004-workouts-core.md` (AC-1)
- **Files to create / modify:**
  - Create `supabase/migrations/20261214000001_create_workouts_schema_and_rls.sql`
  - Create `supabase/migrations/20261214000002_seed_standard_exercises.sql`
- **Files NOT to touch:** `apps/api/**`, `packages/api-client/**`, `apps/mobile/**`, historical migration files (`20261202000001_*`, `20261213000001_*`, `20261213000002_*`), `supabase/seed.sql`, `supabase/.temp/**`

## Execution Plan

1. Create `supabase/migrations/20261214000001_create_workouts_schema_and_rls.sql` per Section 1.1 and 1.2 of [us-0004-workouts-core.md](../../../../designs/features/us-0004-workouts-core.md):
   - Create `app.exercises`, `app.workout_sessions`, and `app.workout_sets` with all `CHECK` constraints, composite FK `(session_id, user_id) ON DELETE CASCADE`, `exercise_id ON DELETE RESTRICT`, `auth.users(id) ON DELETE CASCADE`, partial/FK/RLS indexes, and `app.set_updated_at()` triggers.
   - Revoke all privileges from `PUBLIC`, `anon`, and `elumia_api`; grant `SELECT, INSERT, UPDATE, DELETE` to `authenticated` only.
   - Enable `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` on all three tables with InitPlan-wrapped `(SELECT auth.uid())` policies and zero `USING (true)` rules.
2. Create `supabase/migrations/20261214000002_seed_standard_exercises.sql` idempotently inserting the 45 standard exercises (35 strength + 10 cardio, `user_id = NULL`, unique kebab-case `slug`, `ON CONFLICT (slug) WHERE user_id IS NULL DO NOTHING`) per Section 1.3 of [us-0004-workouts-core.md](../../../../designs/features/us-0004-workouts-core.md).
3. Run `pnpm exec supabase start` and `pnpm exec supabase db reset`, then verify table definitions, `FORCE RLS`, grants, and exact 45-row global catalog count via SQL inspection.

## Verification and Test Plan

- **Commands to run:** `pnpm exec supabase start`, `pnpm exec supabase db reset`, and SQL inspection verifying `relrowsecurity = true`, `relforcerowsecurity = true`, indexes, and `COUNT(*) = 45` for `app.exercises WHERE user_id IS NULL`.
- **Expected verification outcomes:** Clean migration apply and idempotent seed with zero errors (`US-0004` AC-1). Explicitly report that `supabase/tests/` (`pgTAP`) is unconfigured and that full RLS integration tests execute in `TASK-0023` and `TASK-0024`.

## Security and Data Impact

- **Data / Auth / Storage:** Adds `app.exercises`, `app.workout_sessions`, and `app.workout_sets` in the PostgREST-excluded `app` schema with `FORCE RLS`, `elumia_api` fail-closed isolation, and `ON DELETE CASCADE` to `auth.users(id)`. Zero secrets or passwords in SQL migrations.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Partial unique index conflict syntax (`ON CONFLICT (slug) WHERE user_id IS NULL DO NOTHING`) must match `exercises_global_slug_uq` exactly so re-running the seed migration is idempotent.
- **Rollback strategy:** Remove the two uncommitted migration files and re-run `pnpm exec supabase db reset` locally prior to commit.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (PostgreSQL schema and `FORCE RLS` policies approved in `us-0004-workouts-core.md` Section 1).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (Round 2 `Mandatory Deep` isolated review; Round 1 `Must fix` on `auth.users` cascade + `ON DELETE RESTRICT` resolved and live-verified).
- **Closeout (2026-12-16):** verified against the Definition of Done on `a2b50cd` (PR #43 merged). Migrations unchanged since the `supabase db reset` run on `7ca0148`; 35 strength + 10 cardio catalog rows and `FORCE RLS` on the three tables confirmed on the local database; `pgTAP` is not configured.
