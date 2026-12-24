# TASK-0125: API: Recovery Pillar and External Activity Badges in the Weekly Briefing

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0125`
- **Tracking Issue:** `#196`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0121`, `TASK-0124`
- **Size estimate:** `1 file / ~180 lines`

## Technical Objective

Read sleep, HRV, and steps from the health archive, plus External Activities, and fill in the Recovery pillar and the day badges (`AC-1`, `AC-2`, `AC-4`, `AC-6`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 2.2 health reads (lines 196–200) and Section 2.3 (lines 202–243)
  - `apps/api/src/api/routers/health.py` lines 557–595 (error handling)
  - `apps/api/src/api/routers/activity_history.py` lines 40–125 (External Activity columns)
- **Files to create / modify:**
  - Modify `apps/api/src/api/routers/observatory.py`
  - Tests: extend `apps/api/tests/test_observatory_router.py` and `apps/api/tests/test_rls_integration.py`
- **Files NOT to touch:** `routers/health.py`, `services/observatory_scoring.py`, `supabase/**`; do not add the `S2` index.

## Execution Plan

1. Read sleep and step row fields, never `files`, filtered by user, source, channel, and category.
2. Add the HRV daily-median query of Section 2.3.
3. Keep External Activities whose local start date is in the requested week.
4. Map database errors to the generic `500`, logging only the SQLSTATE, and carry over both `shortcut:` notes (Sections 1.2 and 2.3).
5. Write the unit tests and the PostgreSQL test of the HRV query.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs` (report skipped RLS tests), from `apps/api/`; `uv run python scripts/export_openapi.py --check` reports drift until `TASK-0127`: report it, do not commit the export.
- **Expected verification outcomes:**
  - Real PostgreSQL: HRV medians from stored JSON, including a missing file, a non-array, a non-numeric `rmssd`, and samples just outside 1–300 ms.
  - Archive days follow `T1` and `T2` time rules at midnight and with a non-UTC offset.
  - External Activities appear as badges and change neither the Training score, session count, nor `pr_count`.
  - `steps_counted` is `false` only for today below target; a database error returns `500` with no health value in body or logs.

## Security and Data Impact

- **Data / Auth / Storage:** reads sensitive health data under RLS with an explicit `user_id` filter; only daily totals are returned, and no value is logged.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** steps on the export day may be partial (accepted in Section 2.3).
- **Rollback strategy:** revert the router to its `TASK-0124` state.

## Review

- [x] Independent review verdict: `PASS` (round 1, no findings).
