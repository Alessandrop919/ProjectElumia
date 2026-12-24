# TASK-0119: API: Daily Scoring Curves and Health Signal Helpers

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0119`
- **Tracking Issue:** `#190`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `none`
- **Size estimate:** `1 file / ~190 lines`

## Technical Objective

Create the pure scoring module with one function per daily score, `combine_scores`, `merge_sleep_minutes`, `daily_steps`, and `hrv_baseline` (`AC-5`, `AC-6`, `AC-8`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — `D1`, `D2`, `D5` (lines 66–70), Section 2.3 rules (lines 206–210), and Section 2.4 up to the daily values (lines 245–267)
- **Files to create / modify:**
  - Create `apps/api/src/api/services/observatory_scoring.py`
  - Tests: create `apps/api/tests/test_observatory_scoring.py`
- **Files NOT to touch:** routers, schemas, and every other service.

## Execution Plan

1. Implement the daily curves in `Decimal` with half-up rounding; components stay unrounded inside a day.
2. Implement `combine_scores`, returning the score and effective weights with one decimal, or `null` with no part.
3. Implement the sleep, steps, and HRV baseline helpers; malformed input gives no value.
4. Write the boundary tests.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs` (report skipped RLS tests), from `apps/api/`.
- **Expected verification outcomes:**
  - Each curve at and just around its limits; protein target `0`; steps at and below target.
  - HRV baseline with 6 and 7 days, an even number of days (middle values 40 and 50 give 45), and the scored day excluded.
  - Overlapping, split, and midnight-crossing sleep, capped at 24 h; three step rows in one day use the largest; text, malformed, and above-200,000 counts.
  - All eight pillar combinations with effective weights adding up to `100.0`; `75` and `82` without Recovery give `78`; a rest day uses only Nutrition and Recovery.

## Security and Data Impact

- **Data / Auth / Storage:** pure functions; no I/O.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** early rounding shifts totals; covered by the worked example.
- **Rollback strategy:** delete the module and its tests.

## Review

- [x] Independent review verdict: `PASS` (round 2; resolved: HRV near-limit test cases).
