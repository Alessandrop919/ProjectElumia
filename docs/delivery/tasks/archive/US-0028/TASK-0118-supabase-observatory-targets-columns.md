# TASK-0118: Supabase: Weekly Workout and Daily Step Target Columns on app.profiles

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0118`
- **Tracking Issue:** `#189`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `supabase`
- **Dependencies:** `none`
- **Size estimate:** `1 file / ~25 lines`

## Technical Objective

Add `weekly_workout_target` and `daily_step_target` to `app.profiles` with the defaults and range checks approved as `S1` (`AC-3`).

## File Scope

- **Files to read before starting:**
  - [supabase/AGENTS.md](../../../../../supabase/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 1.1 (lines 131–145)
- **Files to create / modify:**
  - Create `supabase/migrations/<next timestamp>_add_observatory_targets.sql`
- **Files NOT to touch:** existing migrations, `supabase/config.jsonc`, `supabase/seed.sql`, `apps/**`; no index on `app.health_records` (`S2` was not adopted).

## Execution Plan

1. Write the migration with the SQL of design Section 1.1 and a rollback comment.
2. Ask the user before `supabase db reset`: it erases the local database, including any imported Samsung Health export.
3. Apply the migration and inspect the columns, defaults, and both checks.

## Verification and Test Plan

- **Commands to run:** `pnpm exec supabase db reset` (after the confirmation above); `uv run pytest -rs` from `apps/api/`. `supabase/tests/` (`pgTAP`) is not configured.
- **Expected verification outcomes:**
  - Migrations apply cleanly from zero; existing profile rows receive `4` and `8000`, and `updated_at` does not change.
  - Grants, policies, and forced RLS on `app.profiles` are unchanged; the existing RLS suite passes.
  - Automated tests of both check constraints are added by `TASK-0121`.

## Security and Data Impact

- **Data / Auth / Storage:** additive schema change `S1`, approved by the user on 2026-12-24; existing owner-only policies cover the columns.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** `supabase db reset` destroys local data.
- **Rollback strategy:** drop the two columns; only saved targets are lost.

## Review

- [x] Independent review verdict: `PASS` (no findings).
- Verification note: applied with `supabase migration up`; apply-from-zero with `supabase db reset` was not run.
