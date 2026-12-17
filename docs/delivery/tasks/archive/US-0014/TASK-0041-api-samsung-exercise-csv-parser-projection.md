# TASK-0041: Samsung Exercise CSV Parser, Activity Type Mapping & Projection (Pure Functions)

- **ID:** `TASK-0041`
- **Tracking Issue:** `#70`
- **Parent User Story:** `US-0014` (`#68`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/api`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Implement Sections 2.3 to 2.5 of [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) as pure, I/O-free functions: `parse_exercise_csv`, `project_exercise`, and the 13-type code mapping. Covers the parsing side of `AC-5`, `AC-6`, `AC-9`, `AC-10`. No endpoint, no database.

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md`, `apps/api/README.md`, `apps/api/src/README.md`, [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) (Sections 2.3 to 2.5 and 6)
- **Files to create / modify:**
  - Create `apps/api/src/api/health/__init__.py`
  - Create `apps/api/src/api/health/samsung_exercise_csv.py`
  - Create `apps/api/tests/test_samsung_exercise_csv.py`
- **Files NOT to touch:** `apps/api/src/api/routers/**`, `apps/api/src/api/schemas/**`, `apps/api/src/api/main.py`, `supabase/**`, `packages/**`, `apps/mobile/**`

## Execution Plan

1. Implement file-level checks (metadata line, header, required columns, duplicate headers, 20,000-row cap) with reason codes and line numbers only.
2. Implement row-level checks and skip counting (`invalid_row`, `invalid_id`, `invalid_time`, `invalid_offset`, `other_source`), BOM removal, and the payload envelope omitting empty cells.
3. Implement `project_exercise` conversions and the constant code dictionary.
4. Confirm the time format and the `update_time` text format against the real export locally (Section 6, no data committed) and record only formats in the design.

## Verification and Test Plan

- **Commands to run:** `uv run ruff check`, `uv run pytest -rs` (from `apps/api/`, local Supabase stack running; report any skip), `uv run python scripts/export_openapi.py --check` (drift expected until TASK-0045; report it as such, not as passed)
- **Expected verification outcomes:**
  - Every file-level failure and every skip reason, trailing empty cell tolerated, BOM, unknown columns kept, duplicate `datauuid`, exactly 20,000 and 20,001 rows.
  - Projection: every mapping row, code `0` and out-of-range codes map to `other`, unit conversions, `0` distance kept, `0` heart rate becomes `NULL`, missing duration falls back to `end - start`, non-finite values become `NULL`.

## Security and Data Impact

- **Data / Auth / Storage:** Parses untrusted input; values are never logged, errors carry only line numbers, column names, and reason codes.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Samsung format drift between versions; mitigated by unpinned metadata versions and kept unknown columns.
- **Rollback strategy:** Delete the new files.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion (open item: real-export format confirmation, plan step 4).
- [x] Independent review verdict: `PASS` after 3 rounds: round 1 and 2 findings resolved (Overflow, int() digit limit, regex backtracking, O(n^2) header check, NUL, payload amplification via header names).
