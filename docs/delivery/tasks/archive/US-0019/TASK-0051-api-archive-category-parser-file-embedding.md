# TASK-0051: API: Generic Category CSV Parser, Record Rules & Per-Record JSON File Embedding (Pure Functions)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0051`
- **Tracking Issue:** `#84`
- **Parent User Story:** `US-0019` (`#82`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Implement the pure parsing layer of Sections 2 and 3 of [us-0019-full-health-data-archive.md](../../../../designs/features/us-0019-full-health-data-archive.md): archived and excluded categories, time rules T1–T3, `NULL` offset (`D3`), `datauuid` and `row-sha256:` identifiers (`D4`), source rule (`D5`, `D6`), payload envelope with `export_id` validation, file-name validation and `files.<field>` merge rules, record caps. No database access. `com.samsung.shealth.exercise` delegates to the existing US-0014 parser and projection. Covers `AC-1`, `AC-2`, `AC-3` and the `AC-7` rules.

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`, `apps/api/README.md`, `apps/api/src/api/health/samsung_exercise_csv.py`, `apps/api/tests/test_samsung_exercise_csv.py`, [us-0019-full-health-data-archive.md](../../../../designs/features/us-0019-full-health-data-archive.md) (Sections 2, 3, 7)
- **Files to create / modify:**
  - Create `apps/api/src/api/health/archive_parser.py`
  - Create `apps/api/tests/test_archive_parser.py`
- **Files NOT to touch:** `apps/api/src/api/health/samsung_exercise_csv.py` (reuse only), routers, schemas, `supabase/**`, `packages/**`, `apps/mobile/**`

## Execution Plan

1. Write tests first for each rule and boundary.
2. Implement category classification and the time, identifier and source rules as pure functions returning rows plus skip reasons.
3. Implement the envelope builder and the file merge decision (`older_export`, `no_record`, `invalid_json` including `\u0000`, `record_too_large`).

## Verification and Test Plan

- **Commands to run:** from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`
- **Expected verification outcomes:** tests fail if a rule breaks: T1, T2, T3, `invalid_time`, `invalid_offset`, `NULL` offset, row-hash id, missing package column, `D6` skip, excluded and unknown categories, `export_id` `^\d{14}$`, file-name validation, `older_export`, an identical file rewrites nothing, the 16 MiB boundary. Errors and logs contain no cell values.

## Security and Data Impact

- **Data / Auth / Storage:** parses untrusted input, no persistence; error messages never include cell or file content.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the merge rules could let an older export overwrite newer files.
- **Rollback strategy:** delete the two new files.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` after 3 review rounds: surrogate/NUL handling, file-name and category validation, excluded-category skip, parsed-JSON `plan_file` input, export_id validation fixed; round-3 fixes verified by checks only, not re-reviewed (3-iteration cap).
