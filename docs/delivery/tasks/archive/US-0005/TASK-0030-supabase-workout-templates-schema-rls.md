# TASK-0030: Create app.workout_templates & app.workout_template_sets, Session Origin Reference, FORCE RLS & Integration Tests

- **ID:** `TASK-0030`
- **Tracking Issue:** `#50`
- **Parent User Story:** `US-0005` (`#49`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `supabase`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** none

## Technical Objective

Implement Section 1 of [us-0005-workout-templates.md](../../../../designs/features/us-0005-workout-templates.md) as one additive migration, and cover it in the RLS integration suite. Database level of `AC-1` to `AC-5`, `AC-14`, and `AC-15`.

## File Scope

- **Files to read before starting:** `supabase/AGENTS.md`, `supabase/README.md`, `supabase/migrations/20261214000001_create_workouts_schema_and_rls.sql`, `supabase/migrations/20261216000001_restrict_workout_sets_exercise_ownership.sql`, `apps/api/AGENTS.md`, `apps/api/tests/conftest.py`, `apps/api/tests/test_rls_integration.py`, `docs/designs/features/us-0005-workout-templates.md` (Sections 1 and 6)
- **Files to create / modify:**
  - Create `supabase/migrations/20261216000002_create_workout_templates.sql` (next free timestamp if a later migration is merged first)
  - Modify `apps/api/tests/test_rls_integration.py`
- **Files NOT to touch:** existing files in `supabase/migrations/`, `supabase/config.jsonc`, `supabase/seed.sql`, `apps/api/src/**`, `apps/mobile/**`, `packages/**`

## Execution Plan

1. Create both tables with named constraints, indexes, the `updated_at` trigger, grants, and policies (Sections 1.1, 1.2, and 1.4).
2. Add `workout_sessions.template_id` with the composite foreign key, `ON DELETE SET NULL (template_id)`, and its partial index (Section 1.3).
3. Replace `app.cascade_delete_user_exercise_sets()` as specified in Section 1.5, keeping `SECURITY DEFINER`, the empty `search_path`, and the `REVOKE`.
4. Add the integration tests listed below.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm exec supabase db reset` (from the repo root; recreates the local database)
  - `uv run ruff check` (from `apps/api/`)
  - `uv run pytest -rs` (from `apps/api/`, local Supabase stack running; report any skip)
- **Expected verification outcomes:**
  - Isolation on both tables, and no access without `SET LOCAL ROLE`.
  - Another user's custom exercise and a cross-owner `template_id` are rejected.
  - Constraint boundaries: name length `0/1/80/81` and case-insensitive duplicates; repetitions `0/1/1000/1001`; maximum equal to or below the minimum; cardio set without targets; distance `0`.
  - Deleting a template clears the origin and leaves the session's sets unchanged.
  - Deleting an account succeeds when a custom exercise is used by both a template and a linked session.
  - Deleting a custom exercise used only by a template is rejected.
  - `pgTAP` is not configured: state it in the report.

## Security and Data Impact

- **Data / Auth / Storage:** New tables, RLS policies, and a `SECURITY DEFINER` function body. Approved by the user on 2026-12-16 (design decision `D4`), for the changes in Section 1 only. `Mandatory Deep` review.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** A plain `ON DELETE SET NULL` would also try to clear the `NOT NULL` `user_id`; an unchanged deletion function could block account deletion.
- **Rollback strategy:** Before commit, delete the migration and run `supabase db reset`. After release, follow Section 1.6; it permanently deletes templates and origin references.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `approved` (Deep, isolated context, 2026-12-16; no findings).
