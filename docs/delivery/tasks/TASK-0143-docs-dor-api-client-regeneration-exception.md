# TASK-0143: Docs: Regenerate the API Client in the Same Task That Changes the Contract

- **ID:** `TASK-0143`
- **Tracking Issue:** `#223`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~5 lines`

## Technical Objective

`apps/api/AGENTS.md` requires regenerating `@elumia/api-client` on every contract change, but Definition of Ready item `11` limits a task to one area, so `US-0028` tasks deferred it to a later task. Result: 8 of the last 15 CI failures are OpenAPI drift, and PR 178 was merged with a failing `api` job. The user approved regenerating both the contract and the client in the API task itself.

## File Scope

- **Files to read before starting:** `docs/delivery/DEFINITION_OF_READY.md`, `apps/api/AGENTS.md` (section `Commands`), `packages/api-client/README.md` (sections `Invariants` and `Verification`)
- **Files to create / modify:** `docs/delivery/DEFINITION_OF_READY.md`
- **Files NOT to touch:** `apps/api/AGENTS.md` (its regeneration command is fixed by `TASK-0150`), `.agents/skills/**` (`TASK-0145`, `TASK-0146`)

## Execution Plan

1. Below the item `11` table add: "Exception: a task that changes the API contract also regenerates `packages/api-client/openapi.json` and `src/generated/` in the same task, and updates the route and SDK lists in `packages/api-client/README.md`. These files do not count toward the area, file, or line limits, and the task runs that README's checks too."
2. State that hand-written client changes still belong to a separate `packages/api-client` task.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`.
- **Expected verification outcomes:** passes; the exception conflicts with no other rule in `docs/delivery/`, `AGENTS.md`, or the two task skills.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Verification Results

Recorded `2026-12-24`. `node scripts/verify-governance.mjs` passes; no conflicting rule found in `docs/delivery/`, `AGENTS.md`, or the two task skills.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings; nice to have: plan breaking contract changes with their mobile adaptation, and do not run a contract-changing API task in parallel with mobile or api-client tasks).
