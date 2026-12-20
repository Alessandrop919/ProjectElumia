# TASK-0117: Docs: Sync README Contracts for US-0024 Exercise Insights

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0117`
- **Tracking Issue:** `#176`
- **Parent User Story:** `US-0024` (`#169`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `TASK-0113`, `TASK-0115`, `TASK-0116`
- **Size estimate:** `3 files / ~40 lines`

## Technical Objective

Update the `Interface`, `Invariants`, `Side Effects`, and `Verification` sections of the three README contracts to reflect the two new read-only operations, the regenerated client, and the new mobile route and entry points, without overwriting human notes.

## File Scope

- **Files to read before starting:**
  - [us-0024-exercise-insights.md](../../../../designs/features/us-0024-exercise-insights.md) — Sections 2.1, 3, and 4.1 (lines 96–108, 208–222)
  - The merged code of `TASK-0111`–`TASK-0116`
- **Files to create / modify:**
  - `apps/api/README.md`
  - `packages/api-client/README.md`
  - `apps/mobile/README.md`
- **Files NOT to touch:** source code, `docs/designs/**`, `docs/requirements/**`, `docs/product/**`.

## Execution Plan

1. Add `getExerciseInsights` and `listExerciseHistory` to the API contract (read-only, RLS, `404` semantics, pagination bounds).
2. Note the new operations in the client contract.
3. Add the insights route and its entry points to the mobile contract.

## Verification and Test Plan

- **Commands to run:** `uv run --directory apps/api python scripts/export_openapi.py --check`; relative-link check of the edited files.
- **Expected verification outcomes:** every statement matches the merged code; no drift; links resolve.

## Security and Data Impact

- **Data / Auth / Storage:** `none`
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (round 1, isolated reviewer; 0 findings).
