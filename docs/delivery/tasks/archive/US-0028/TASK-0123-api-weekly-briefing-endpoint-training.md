# TASK-0123: API: Weekly Briefing Endpoint with the Training Pillar

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0123`
- **Tracking Issue:** `#194`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0118`, `TASK-0120`, `TASK-0122`
- **Size estimate:** `3 files / ~300 lines`

## Technical Objective

Add `GET /v1/observatory/weekly-briefing` (`getWeeklyObservatoryBriefing`) with the full response contract, week validation, profile targets, and Training reads. Nutrition and Recovery stay `null`, and External Activities empty, until `TASK-0124` and `TASK-0125` (`AC-1`, `AC-2`, `AC-4`, `AC-7`, `AC-8`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 2.2 (lines 182–200) and Section 2.5 (lines 283–347)
  - `apps/api/src/api/services/observatory_scoring.py`
  - `apps/api/src/api/routers/workouts.py` lines 646–690 (`hydrate_session_summaries`)
- **Files to create / modify:**
  - Create `apps/api/src/api/schemas/observatory.py`
  - Create `apps/api/src/api/routers/observatory.py`
  - Modify `apps/api/src/api/main.py` (register the router)
  - Tests: create `apps/api/tests/test_observatory_router.py`
- **Files NOT to touch:** `routers/workouts.py`, `routers/nutrition_diary.py`, `packages/api-client/**`, `supabase/**`.

## Execution Plan

1. Add the response models of Section 2.5.
2. Validate `week_start`, resolve the timezone and targets, and add a module-level `_utc_now()`.
3. Read the sessions of both weeks with UTC bounds and the earlier-workout check; hydrate only the requested week.
4. Call `score_week` for both weeks, assemble the seven days, and register the router.
5. Write the endpoint tests.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs` (report skipped RLS tests), from `apps/api/`; `uv run python scripts/export_openapi.py --check` reports drift until `TASK-0127`: report it, do not commit the export.
- **Expected verification outcomes:**
  - `401` without taking a connection; a Tuesday, a future week, and a week before `2000-01-03` return `422`.
  - No profile row gives `UTC` and the default targets; a changed target changes the next response.
  - Day `status` values, empty future days, and previous score and change, including `null`.
  - Week limits in `America/Los_Angeles`, `Pacific/Kiritimati`, and a daylight-saving week.

## Security and Data Impact

- **Data / Auth / Storage:** read-only under `AuthenticatedDb` (RLS); every new query also filters on `user_id`.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** local week limits converted wrongly to UTC; covered by the timezone tests. If the change outgrows the size estimate, stop and propose a split.
- **Rollback strategy:** delete the two new files and the router registration.

## Review

- [x] Independent review verdict: `PASS` (round 1, no blocking findings).
