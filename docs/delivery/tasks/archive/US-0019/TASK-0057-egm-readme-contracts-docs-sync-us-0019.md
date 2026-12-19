# TASK-0057: Sync EGM README.md Contracts & docs/INDEX.md for US-0019

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0057`
- **Tracking Issue:** `#90`
- **Parent User Story:** `US-0019` (`#82`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0050, TASK-0051, TASK-0052, TASK-0053, TASK-0054, TASK-0055, TASK-0056`
- **Size estimate:** `5 files / ~50 lines`

## Technical Objective

Update the impacted README contracts (`Interface`, `Invariants`, `Side Effects`, `Verification`) so they match the delivered code of US-0019, and check `docs/INDEX.md`. Stays `Draft` until every other task is `Done`.

## File Scope

- **Files to read before starting:** `docs/operations/AGENT_TOOLING.md`, `apps/api/README.md`, `apps/api/src/api/README.md`, `supabase/README.md`, `packages/api-client/README.md`, `apps/mobile/README.md`, `docs/INDEX.md`, the merged diff of the dependency tasks
- **Files to create / modify:**
  - Modify `apps/api/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`, `supabase/README.md`, `packages/api-client/README.md`, `apps/mobile/README.md`
  - Modify `docs/INDEX.md` only if a permanent doc was added or moved
- **Files NOT to touch:** source code, approved docs in `docs/product/`, `docs/requirements/`, `docs/designs/`, `docs/architecture/`

## Execution Plan

1. Read the delivered code of each area.
2. Update only the contract sections that changed, keeping valid human notes.
3. Verify every link.

## Verification and Test Plan

- **Commands to run:** none beyond a link check of the edited files (documentation only; no code checks apply).
- **Expected verification outcomes:** contracts match the delivered code and every link resolves.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** contracts drift if code changes later.
- **Rollback strategy:** revert the README edits.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (no blocking findings; verified against delivered `US-0019` code and `node scripts/verify-governance.mjs`).
