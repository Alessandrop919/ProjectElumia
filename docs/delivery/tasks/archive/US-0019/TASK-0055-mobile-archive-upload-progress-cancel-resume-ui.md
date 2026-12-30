# TASK-0055: Mobile: Chunked Upload Hook, Progress by Category, Cancel & Result in the Import Screen

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0055`
- **Tracking Issue:** `#88`
- **Parent User Story:** `US-0019` (`#82`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0054`

## Technical Objective

Wire the engine into the import flow per Sections 6.1 and 6.3 of [us-0019-full-health-data-archive.md](../../../../designs/features/us-0019-full-health-data-archive.md): start the import, send chunks in plan order, show committed over total chunks by category and overall, keep `Cancel` responsive by aborting the in-flight request, resume from the first missing chunk, stop and clear state on `409`, call complete, show per-category added, updated, unchanged and skipped, and show the archived record count and last import time in `Integrations`. Covers `AC-5`, `AC-6`, `AC-8`, `AC-11`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/src/features/health/useSamsungImport.ts`, `apps/mobile/src/features/health/IntegrationsScreen.tsx`, `apps/mobile/src/features/health/chunk-plan.ts`, `apps/mobile/src/features/health/resume-store.ts`, `apps/mobile/src/features/health/__tests__/import-flow.test.tsx`, `apps/mobile/src/features/health/__tests__/integrations.test.tsx`
- **Files to create / modify:**
  - Modify `apps/mobile/src/features/health/useSamsungImport.ts`
  - Modify `apps/mobile/src/features/health/IntegrationsScreen.tsx`
  - Modify `apps/mobile/src/features/health/__tests__/import-flow.test.tsx` and `integrations.test.tsx`
- **Files NOT to touch:** `chunk-plan.ts` and `resume-store.ts` (fix in a follow-up task), `apps/api/**`, `packages/**`, `package.json`

## Execution Plan

1. Write flow tests first: progress, cancel mid-chunk, resume skips committed chunks, `409` stops without restarting, per-category result.
2. Implement the hook and screen changes, with accessibility labels for progress and `Cancel`.

## Verification and Test Plan

- **Commands to run:** from `apps/mobile/`: `npx tsc --noEmit`, `npx expo lint`, `npx jest`
- **Expected verification outcomes:** tests fail if committed chunks are re-sent after a resume, `Cancel` does not abort the request, or `409` starts a new import; no health values in logs or UI errors.

## Security and Data Impact

- **Data / Auth / Storage:** sends health data only to the Elumia API; error messages carry no cell values.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** state races between cancel and chunk commit.
- **Rollback strategy:** revert the modified files.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (no blocking findings; cancel-during-start, storage-clear failure after complete, and two missing race tests fixed).
