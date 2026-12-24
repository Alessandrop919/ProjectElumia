# TASK-0124: API: Nutrition Pillar in the Weekly Briefing

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0124`
- **Tracking Issue:** `#195`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0123`
- **Size estimate:** `1 file / ~90 lines`

## Technical Objective

Read nutrition targets and diary entries for both weeks and fill in the Nutrition pillar and each day's nutrition totals (`AC-1`, `AC-2`, `AC-5`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 2.2 nutrition read (line 195), Section 2.5 (lines 299–306, 332–334), and Files row 6 (line 462)
  - `apps/api/src/api/routers/nutrition_diary.py` (`_ENTRY_COLUMNS`, `_fetch_targets`, `_row_contribution`)
  - `apps/api/src/api/routers/observatory.py` (from `TASK-0123`)
- **Files to create / modify:**
  - Modify `apps/api/src/api/routers/observatory.py`
  - Tests: extend `apps/api/tests/test_observatory_router.py`
- **Files NOT to touch:** `routers/nutrition_diary.py`, `schemas/nutrition.py`, `services/observatory_scoring.py`.

## Execution Plan

1. Read the entries of both weeks with an explicit `user_id` filter, selecting `_ENTRY_COLUMNS` first and in order.
2. Group by day with `_row_contribution` and `sum_nutrition_totals`, then pass the days to `score_week`.
3. Fill in the pillar, coverage, and averages; write the tests.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs` (report skipped RLS tests), from `apps/api/`; `uv run python scripts/export_openapi.py --check` reports drift until `TASK-0127`: report it, do not commit the export.
- **Expected verification outcomes:**
  - No targets: `targets_configured` is `false` and the score `null`, while logged totals are still returned.
  - Today below 90% of a target is shown but not scored; an entry on a future day changes no score.
  - Averages cover `logged_days` only and round half up to one decimal.

## Security and Data Impact

- **Data / Auth / Storage:** read-only under RLS with an explicit `user_id` filter.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a different column order breaks `_row_contribution`; covered by a test with distinct macro values.
- **Rollback strategy:** revert the router to its `TASK-0123` state.

## Review

- [x] Independent review verdict: `PASS` (round 1, no findings).
