# TASK-0052: API: Archive Import Start/Chunk/Complete Endpoints, Generation Check & Per-Category Results

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0052`
- **Tracking Issue:** `#85`
- **Parent User Story:** `US-0019` (`#82`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0050, TASK-0051`

## Technical Objective

Implement `startHealthArchiveImport`, `importHealthArchiveChunk` (`kind` `csv` or `files`) and `completeHealthArchiveImport` per Sections 4, 6.1 and 6.2 of [us-0019-full-health-data-archive.md](../../../../designs/features/us-0019-full-health-data-archive.md): 5 MiB body cap before a connection, consent `403`, per-user lock then generation check (`409 import_superseded`), batched upsert and file attach, per-category results, `last_completed_at`, `archived_record_count` in `getSamsungHealthIntegration`, and `deleteHealthData` removing the generation row. The US-0014 endpoint stays unchanged. Covers `AC-4`, `AC-7` to `AC-9`, `AC-11`, `AC-12`. Stays `Draft` until `TASK-0050` is applied.

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`, `apps/api/README.md`, `apps/api/src/api/routers/health.py`, `apps/api/src/api/schemas/health.py`, `apps/api/src/api/health/archive_parser.py`, `apps/api/tests/test_health_import.py`, [us-0019-full-health-data-archive.md](../../../../designs/features/us-0019-full-health-data-archive.md) (Sections 3.4, 4, 5, 6)
- **Files to create / modify:**
  - Modify `apps/api/src/api/routers/health.py`
  - Modify `apps/api/src/api/schemas/health.py`
  - Create `apps/api/tests/test_health_archive_import.py`
- **Files NOT to touch:** `apps/api/src/api/health/archive_parser.py` (fix defects in a follow-up task), `supabase/**`, `packages/**`, `apps/mobile/**`

## Execution Plan

1. Add schemas and the three routes; read and cap the body before taking a connection.
2. In one transaction per chunk: consent, user lock, generation check, parse with `archive_parser`, upsert rows and attach files, return results.
3. Update `deleteHealthData` and the integration status; map database errors to a generic `500` raised `from None`.
4. Add tests. The full-export measurement belongs to TASK-0056.

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs` (local Supabase running; report any skip), `uv run python scripts/export_openapi.py --check` (drift expected until TASK-0053; report it as such, not as passed)
- **Expected verification outcomes:** `422` over 5 MiB before a connection; `403` without consent; `409` after deletion or a newer generation with nothing written; a re-sent chunk adds nothing; an older export leaves newer rows and files; US-0014 rows keep their data and gain files; the US-0014 endpoint behaves as before; another user's data untouched; no cell or file content in errors or logs.

## Security and Data Impact

- **Data / Auth / Storage:** writes sensitive health data from an untrusted upload; `Mandatory Deep` review. Uses the `app.health_archive_imports` table of TASK-0050.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** import/delete race (lock order); time budget at the chunk cap.
- **Rollback strategy:** revert the three files; imported rows can be removed with `deleteHealthData`.

## Operational Checklist (DoR / DoD)

- [ ] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [ ] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS — third pass; earlier BLOCKED findings (event-loop stall via files re-serialization, budget checked after load, category validation, test gaps) resolved`.
