# TASK-0120: API: Weekly Scoring with Current-Day and Not-Available Rules

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0120`
- **Tracking Issue:** `#191`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0119`
- **Size estimate:** `1 file / ~260 lines`

## Technical Objective

Add `score_week`, which turns one week of daily inputs into the pillar scores, day scores, and Alignment Score, applying `D6` and `D7`. The endpoint calls it for both weeks (`AC-2`, `AC-4`–`AC-8`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — `D5`–`D7` (lines 70–72), Section 2.4 from *Today* on (lines 269–281), and Section 2.5 (lines 283–347)
  - `apps/api/src/api/services/observatory_scoring.py` (from `TASK-0119`)
- **Files to create / modify:**
  - Modify `apps/api/src/api/services/observatory_scoring.py`
  - Tests: extend `apps/api/tests/test_observatory_scoring.py`
- **Files NOT to touch:** routers, schemas, and the daily formulas of `TASK-0119`.

## Execution Plan

1. Define the typed input: the days of the week with session count, diary entry count, nutrition totals, sleep, HRV, and steps; targets; today's date; daily HRV values from 28 days before Monday; and whether a workout exists before the end of the week.
2. Define the typed output, so that the router only maps it: the Training score and effective weight, the day scores, and the Alignment Score, plus every score, effective weight, count, and average of Section 2.5 for Nutrition and Recovery, `hrv.baseline_ms`, and `steps_counted` for each day.
3. Implement the weekly values, applying `D6` to today and `D7` to weeks without workouts, and excluding future days.
4. Add the change against the previous week and write the tests.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs` (report skipped RLS tests), from `apps/api/`.
- **Expected verification outcomes:**
  - `D6` just below and at each threshold, including calories reached and protein not; steps just below and at target.
  - `D7`: never trained, both other pillars missing, first workout after the week, and a tracked week scoring `0`.
  - Meals logged for a future day and future workouts are ignored; no nutrition targets gives `null`; zero logged days gives `null`.
  - Three empty pillars give `null`, not `0`; the change is positive, negative, and `null`.
  - Averages and `days_count` cover the same days, with today left out when `D6` excludes it; `hrv.baseline_ms` comes from the latest scored day; `steps_counted` is `false` only for today below target.

## Security and Data Impact

- **Data / Auth / Storage:** pure functions; no I/O.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** an uncounted today entering `elapsed_days` lowers Nutrition; covered by the `D6` tests.
- **Rollback strategy:** revert the module to its `TASK-0119` state.

## Review

- [x] Independent review verdict: `PASS` (round 2; resolved: exact halves rounding down in Nutrition scores).
