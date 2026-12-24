# TASK-0126: API: Weekly Briefing Isolation Tests and Latency Measurement

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0126`
- **Tracking Issue:** `#197`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `TASK-0121`, `TASK-0125`
- **Size estimate:** `0 files / ~0 lines`

## Technical Objective

Prove across all sources that one user's data never affects another's briefing, and measure the endpoint against the 150 ms p95 goal (`AC-1`, `AC-13`). Tests and measurement only.

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 1.2 (lines 147–162), Non-Functional Requirements (lines 441–442), and *Isolation* tests (line 489)
  - `apps/api/tests/test_rls_integration.py` lines 3471–3495 and 4028 on (health and nutrition fixtures)
- **Files to create / modify:**
  - Tests: extend `apps/api/tests/test_rls_integration.py`
  - Record the measurement under `Review` in this task file
- **Files NOT to touch:** `apps/api/src/**`, `docs/designs/**` (`TASK-0137` records the result there), `supabase/**`.

## Execution Plan

1. Add a two-user test with workouts, meals, targets, health records, and External Activities.
2. Check that the `US-0019` verification export is in the local stack; if not, stop and ask the user to import it.
3. Start the API (on Windows with `--loop asyncio:SelectorEventLoop`) and send 5 warm-up and 100 sequential HTTP requests for the latest week with data, as the account that holds the export; compute p95.
4. Record p95 and conditions, with no health value. Above 150 ms, stop and ask the user.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs` (report skipped RLS tests), from `apps/api/`; the measurement script stays outside the repository.
- **Expected verification outcomes:**
  - Adding or changing any of the second user's data leaves the first user's response identical.
  - p95 is at most 150 ms, or the task stops and reports.

## Security and Data Impact

- **Data / Auth / Storage:** local tests only; the export is personal health data: never print, copy, or commit it, or any token.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** without the export the measurement cannot run, and must not be reported as passed.
- **Rollback strategy:** revert the test changes.

## Review

- **Latency (`AC-13`), 2026-12-24:** p50 44.3 ms, **p95 48.2 ms**, max 51.8 ms against the 150 ms goal.
  - Conditions: local Supabase and API (uvicorn, one process, no reload) on Windows; 5 warm-up then 100 sequential HTTP requests for `week_start=2026-12-14`, the latest week with data.
  - Data: the `US-0019` verification export (102,962 records), imported through the web client into a local test account. That account has no workouts or meals logged in the app.
- [x] Independent review verdict: `PASS` (no findings).
