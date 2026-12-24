# TASK-0122: API: Shared Profile Timezone Helper

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0122`
- **Tracking Issue:** `#193`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Dependencies:** `none`
- **Size estimate:** `3 files / ~60 lines`

## Technical Objective

Move the duplicated `_resolve_valid_timezone` into one module as `resolve_valid_timezone`, with no behavior change, so the briefing can reuse it (`AC-2`, `AC-13`).

## File Scope

- **Files to read before starting:**
  - [apps/api/AGENTS.md](../../../../../apps/api/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Files row 4 (line 460)
  - `apps/api/src/api/routers/workouts.py` lines 350–361
  - `apps/api/src/api/routers/nutrition_diary.py` lines 189–208
- **Files to create / modify:**
  - Create `apps/api/src/api/services/timezones.py`
  - Modify `apps/api/src/api/routers/workouts.py`
  - Modify `apps/api/src/api/routers/nutrition_diary.py`
  - Tests: only the references to the moved helper in `apps/api/tests/`, if any
- **Files NOT to touch:** SQL, endpoints, and response models of both routers.

## Execution Plan

1. Confirm that the two copies behave the same; stop and report if they differ.
2. Move the function and its constants, then update both routers and any test reference.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs` (report skipped RLS tests), from `apps/api/`.
- **Expected verification outcomes:**
  - Missing, blank, and unknown timezones still give `UTC`; a valid IANA name is returned.
  - Existing workout summary and nutrition diary tests pass with unchanged assertions; no private copy remains.

## Security and Data Impact

- **Data / Auth / Storage:** `none`.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** tests that patch the old private name; found by searching for it.
- **Rollback strategy:** restore the two private functions and delete the module.

## Review

- [x] Independent review verdict: `PASS` (no findings).
