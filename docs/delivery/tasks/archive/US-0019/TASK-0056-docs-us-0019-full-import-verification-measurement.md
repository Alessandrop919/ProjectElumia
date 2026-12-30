# TASK-0056: Docs: Full-Export Import Verification, Final Storage Measurement & Chunk Timing

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0056`
- **Tracking Issue:** `#89`
- **Parent User Story:** `US-0019` (`#82`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Verification / QA Agent`
- **Dependencies:** `TASK-0050, TASK-0051, TASK-0052, TASK-0053, TASK-0054, TASK-0055`

## Technical Objective

Run a full chunked import of the verification export against the local stack, measure the archive tables by the method of Section 1.1 of [us-0019-full-health-data-archive.md](../../../../designs/features/us-0019-full-health-data-archive.md) and the p95 chunk time, and record both, with the real chunk count, in that addendum, as the addendum designates. An overrun above 250 MB makes the story `Blocked` and is reported to the user (`AC-10`). Covers `AC-10`, `AC-12`. This task may edit the approved addendum only to record the measured values.

## File Scope

- **Files to read before starting:** `docs/operations/AGENT_TOOLING.md`, [us-0019-full-health-data-archive.md](../../../../designs/features/us-0019-full-health-data-archive.md) (Sections 1 and 4)
- **Files to create / modify:**
  - Modify `docs/designs/features/us-0019-full-health-data-archive.md` (Section 1.2 measurement and Section 4 timing only)
- **Files NOT to touch:** source code, `docs/product/`, `docs/requirements/`, `docs/architecture/`; no export data or generated files committed

## Execution Plan

1. Import the verification export locally through the app or the API.
2. Measure `pg_total_relation_size` of `app.health_records` and `app.external_activities` and the p95 chunk time; record counts only, never values.
3. Update the addendum and report any budget overrun.

## Verification and Test Plan

- **Commands to run:** the local import run; as regression checks `uv run pytest -rs` from `apps/api/` and `npx jest` from `apps/mobile/`.
- **Expected verification outcomes:** total within 250 MB and p95 within 10 s, otherwise the story is `Blocked` and the overrun reported; US-0014 External Activities unchanged.

## Security and Data Impact

- **Data / Auth / Storage:** no export data or health values enter the repository.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the local export file may be unavailable; local machine speed skews the p95.
- **Rollback strategy:** revert the addendum edit.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (no Must fix; like-for-like size comparison, stale local-state note and Section 4 wording fixed; Section 1.3 stale "Measured" line left for user decision).
