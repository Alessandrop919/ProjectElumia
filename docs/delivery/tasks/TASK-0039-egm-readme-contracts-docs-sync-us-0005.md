# TASK-0039: Sync EGM README.md Contracts & docs/INDEX.md for US-0005

- **ID:** `TASK-0039`
- **Tracking Issue:** `#59`
- **Parent User Story:** `US-0005` (`#49`)
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0037`, `TASK-0038`

## Technical Objective

Synchronize the impacted `README.md` contracts and `docs/INDEX.md` with the delivered `US-0005` code. Covers the documentation required to close `AC-16`.

## File Scope

- **Files to read before starting:** `README.md`, `supabase/README.md`, `apps/api/README.md`, `apps/api/src/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`, `packages/api-client/README.md`, `apps/mobile/README.md`, `docs/INDEX.md`, `docs/requirements/user-stories/US-0005-workout-templates.md`, `docs/designs/features/us-0005-workout-templates.md` (the whole document)
- **Files to create / modify:**
  - Modify `supabase/README.md`
  - Modify `apps/api/README.md`, `apps/api/src/README.md`, `apps/api/src/api/README.md`, and `apps/api/tests/README.md`
  - Modify `packages/api-client/README.md`
  - Modify `apps/mobile/README.md`
  - Modify root `README.md`
  - Modify `docs/INDEX.md`
- **Files NOT to touch:** `docs/product/**`, `docs/designs/**`, `docs/architecture/**`, source code and migrations

## Execution Plan

1. Update interfaces, invariants, side effects, and verification sections from the merged code, not from the design. Leave a file unchanged if nothing in it is affected.
2. Update the `US-0005` statuses in `docs/INDEX.md`.
3. Check every relative link in the modified files.

## Verification and Test Plan

- **Commands to run:**
  - `git diff --check`
  - Link and consistency inspection of every modified file
- **Expected verification outcomes:**
  - Every documented route, operation, table, and command exists in the code.
  - No broken relative links.
  - Existing human notes are preserved.

## Security and Data Impact

- **Data / Auth / Storage:** `none` (documentation only).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Copying the design instead of verifying the code would record behavior that was not delivered.
- **Rollback strategy:** Revert the modified files.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../DEFINITION_OF_READY.md) prior to start.
- [ ] Satisfies [DEFINITION_OF_DONE.md](../DEFINITION_OF_DONE.md) upon completion.
- [ ] Independent review verdict: `pending`.
