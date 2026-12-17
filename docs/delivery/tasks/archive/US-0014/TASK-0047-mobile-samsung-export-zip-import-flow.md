# TASK-0047: Mobile ZIP Selection, CSV Extraction, Upload & Result

- **ID:** `TASK-0047`
- **Tracking Issue:** `#76`
- **Parent User Story:** `US-0014` (`#68`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0046`

## Technical Objective

Implement Section 4.3 of [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md): pick the export ZIP, read its bytes on Web and Android, extract only the workout sessions CSV with `fflate`, upload it, and show the result. Covers `AC-4`, `AC-8`, `AC-16`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/src/features/health/IntegrationsScreen.tsx`, `apps/mobile/src/lib/api.ts`, [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) (Sections 4.3, 6)
- **Files to create / modify:**
  - Create `apps/mobile/src/features/health/export-zip.ts` (pure ZIP matching and extraction)
  - Create `apps/mobile/src/features/health/useSamsungImport.ts`
  - Create `apps/mobile/src/features/health/__tests__/export-zip.test.ts` and `import-flow.test.tsx`
  - Modify `apps/mobile/src/features/health/IntegrationsScreen.tsx` (import action and result only)
- **Files NOT to touch:** `apps/mobile/src/features/workouts/**`, `apps/mobile/package.json`, `apps/api/**`, `packages/**`

## Execution Plan

1. Implement the entry matcher exactly as in Section 4.3 step 4 with `unzipSync` filtered to that entry; reject zero or multiple matches and files above 300 MiB on the device, with the `shortcut:` comment of Section 4.3.
2. Read bytes per platform and delete the Android cache copy in `finally`.
3. Reject a decoded CSV above 5 MiB, upload as `text/csv`, show the counts, and keep `Retry` on failure.
4. Add tests.

## Verification and Test Plan

- **Commands to run:** `npx tsc --noEmit`, `npx expo lint`, `npx jest` (from `apps/mobile/`; build `@elumia/api-client` first)
- **Expected verification outcomes:**
  - The `weather` sibling and nested folders: match behavior; no match, two matches, 300 MiB and 5 MiB boundaries reject with no request.
  - The request carries the exact CSV body and header; file and CSV are never logged; result counts and failure with `Retry` render.
  - Manual: import on Web and on an Android development build.

## Security and Data Impact

- **Data / Auth / Storage:** Handles the user's health export locally; sends only one CSV to the Elumia API and never logs or persists it.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Whole-ZIP read into memory on low-memory devices (documented `shortcut:`).
- **Rollback strategy:** Revert the new files and the screen changes.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (round 2, Deep tier; round 1 BLOCKED on 4 findings, all resolved: cache copy deleted on >300 MiB rejection, card refresh after import, no Web auto-start after consent, source_type_code in detail).
