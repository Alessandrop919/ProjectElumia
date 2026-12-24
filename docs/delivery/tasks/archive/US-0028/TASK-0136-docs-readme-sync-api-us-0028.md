# TASK-0136: Docs: README Contracts for Supabase, API, and API Client (US-0028)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0136`
- **Tracking Issue:** `#207`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `TASK-0127`
- **Size estimate:** `5 files / ~90 lines`

## Technical Objective

Update the README contracts of `supabase/`, `apps/api/`, and `packages/api-client/` for the new columns, endpoint, services, tests, and client operation, without overwriting human notes (`AC-13`).

## File Scope

- **Files to read before starting:**
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Sections 1.1 and 2.1–2.3 (lines 131–243)
  - `apps/api/src/api/routers/observatory.py`
  - `apps/api/src/api/services/observatory_scoring.py`
- **Files to create / modify:**
  - Modify `supabase/README.md`
  - Modify `apps/api/README.md`
  - Modify `apps/api/src/api/README.md`
  - Modify `apps/api/tests/README.md`
  - Modify `packages/api-client/README.md`
- **Files NOT to touch:** source code, `docs/**`, and the READMEs of `TASK-0137`.

## Execution Plan

1. Update `Interface`, `Invariants`, `Side Effects`, and `Verification` where the contract changed.
2. Update the route and operation counts from the exported schema.
3. Run the governance check.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`.
- **Expected verification outcomes:**
  - Every documented name, path, and count matches the code; links resolve.

## Security and Data Impact

- **Data / Auth / Storage:** `none`; no health value or secret in the documentation.
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (round 2; 3 doc-accuracy findings resolved).
