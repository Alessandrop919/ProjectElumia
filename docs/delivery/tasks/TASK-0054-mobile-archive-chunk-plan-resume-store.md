# TASK-0054: Mobile: Chunk Plan, Quote-Aware CSV Splitting, Filtered Unzip & Device Resume Store

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0054`
- **Tracking Issue:** `#87`
- **Parent User Story:** `US-0019` (`#82`)
- **Status:** `Draft` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0053`

## Technical Objective

Implement the client engine of Sections 4, 5 and 6.3 of [us-0019-full-health-data-archive.md](../designs/features/us-0019-full-health-data-archive.md): the deterministic chunk plan (CSV ranges, then file chunks, packed by serialized body size with a 5% margin under the cap, `file_too_large` counted), quote-aware row splitting, filtered `unzipSync` per chunk, and the resume store (`localStorage` on Web, JSON file through `expo-file-system` on Android; keyed by ZIP size, entry count and export stamp; no health values). Covers `AC-4`, `AC-6`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/README.md`, `apps/mobile/src/features/health/export-zip.ts`, `apps/mobile/src/features/health/__tests__/export-zip.test.ts`, [us-0019-full-health-data-archive.md](../designs/features/us-0019-full-health-data-archive.md) (Sections 4, 5, 6.3, 7)
- **Files to create / modify:**
  - Create `apps/mobile/src/features/health/chunk-plan.ts`
  - Create `apps/mobile/src/features/health/resume-store.ts`
  - Create `apps/mobile/src/features/health/__tests__/chunk-plan.test.ts` and `resume-store.test.ts`
  - Modify `apps/mobile/src/features/health/export-zip.ts` only if the filtered unzip needs it
- **Files NOT to touch:** `useSamsungImport.ts`, `IntegrationsScreen.tsx`, `apps/api/**`, `packages/**`, `package.json` (no new dependency)

## Execution Plan

1. Write tests first: split at row boundaries outside quotes, plan determinism, packing at the cap, oversized file, resume key and committed-chunk bookkeeping.
2. Implement the plan builder, the splitter, the filtered unzip and the store for both platforms.

## Verification and Test Plan

- **Commands to run:** from `apps/mobile/`: `npx tsc --noEmit`, `npx expo lint`, `npx jest`
- **Expected verification outcomes:** tests fail if a split lands inside a quoted field, the plan changes between runs, a chunk exceeds the cap, or resume state holds health values.

## Security and Data Impact

- **Data / Auth / Storage:** resume state on the device holds no health values; nothing leaves the device here.
- **Dependencies introduced:** `none` (`expo-file-system` is already installed).

## Risks and Rollback

- **Known risks:** memory with a 300 MiB ZIP; Web storage quota.
- **Rollback strategy:** delete the new files and revert `export-zip.ts`.

## Operational Checklist (DoR / DoD)

- [ ] Satisfies [DEFINITION_OF_READY.md](../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../AGENTS.md)).
- [ ] Satisfies [DEFINITION_OF_DONE.md](../DEFINITION_OF_DONE.md) upon completion.
- [ ] Independent review verdict: `[PASS | BLOCKED — summary of resolved findings]`.
