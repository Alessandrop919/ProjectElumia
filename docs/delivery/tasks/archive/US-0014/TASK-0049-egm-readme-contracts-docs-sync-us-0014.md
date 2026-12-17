# TASK-0049: Sync EGM README.md Contracts & docs/INDEX.md for US-0014

- **ID:** `TASK-0049`
- **Tracking Issue:** `#78`
- **Parent User Story:** `US-0014` (`#68`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0040, TASK-0041, TASK-0042, TASK-0043, TASK-0044, TASK-0045, TASK-0046, TASK-0047, TASK-0048`

## Technical Objective

Update the impacted README contracts (`Interface`, `Invariants`, `Side Effects`, `Verification`) so they match the delivered code of US-0014, and check `docs/INDEX.md`. Stays `Draft` until every other task is `Done`.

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

- **Commands to run:** link check of the edited files; no code checks apply (docs only; state it)
- **Expected verification outcomes:**
  - Each README contract matches the code; `docs/INDEX.md` lists every permanent doc of the story.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Contracts that drift from code; mitigated by reading the merged code first.
- **Rollback strategy:** Revert the doc edits.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (Standard tier; no Must fix or Should fix; two Nice to have applied).
