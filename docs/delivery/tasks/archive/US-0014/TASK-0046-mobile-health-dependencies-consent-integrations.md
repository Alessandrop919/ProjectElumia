# TASK-0046: Mobile Dependencies, Consent & Integrations Screens

- **ID:** `TASK-0046`
- **Tracking Issue:** `#75`
- **Parent User Story:** `US-0014` (`#68`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0045`

## Technical Objective

Install the approved dependencies and implement Sections 4.1 and 4.2 of [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md): the `Integrations` screen, the consent screen, the `Profile` entry, and `Delete imported data`. Covers `AC-1` to `AC-3`, `AC-14`, `AC-16`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/README.md`, `apps/mobile/src/app/(app)/profile.tsx`, `apps/mobile/src/features/workouts/ConfirmModal.tsx`, `apps/mobile/src/lib/api.ts`, `docs/designs/DESIGN_SYSTEM.md`, [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) (Sections 4.1, 4.2)
- **Files to create / modify:**
  - Modify `apps/mobile/package.json` and `pnpm-lock.yaml` via `npx expo install expo-document-picker fflate expo-file-system` (approved, decision `P1`)
  - Create the `Integrations` and consent route files under `apps/mobile/src/app/(app)/` (nesting follows the existing `Profile` stack)
  - Create `apps/mobile/src/features/health/IntegrationsScreen.tsx`, `ConsentScreen.tsx`, and `__tests__/integrations.test.tsx`
  - Modify `apps/mobile/src/app/(app)/profile.tsx` (`Integrations` row only)
- **Files NOT to touch:** `apps/mobile/src/features/workouts/HistoryPanel.tsx`, import-flow files of `TASK-0047`, `ios/`, `android/`, `app.json` (unless a config plugin is required by the picker docs)

## Execution Plan

1. Install the three packages with `npx expo install` and check the SDK-matching docs.
2. Build the screens with loading, empty, and retryable error states, the iOS note, and the consent gate before `Import`.
3. Wire `Delete imported data` through `ConfirmModal` and refresh the entry.
4. Add tests.

## Verification and Test Plan

- **Commands to run:** `npx tsc --noEmit`, `npx expo lint`, `npx jest` (from `apps/mobile/`; build `@elumia/api-client` first)
- **Expected verification outcomes:**
  - Loading, empty, error-with-retry, and imported states; consent shown once and not again after `Accept`; `Cancel` changes nothing.
  - `Import` hidden on iOS with the note; delete confirmation calls `deleteHealthData` and refreshes.

## Security and Data Impact

- **Data / Auth / Storage:** Mobile only calls the Elumia API; no health data logged. Dependency approval: decision `P1` of the approved design.
- **Dependencies introduced:** `expo-document-picker, fflate, expo-file-system (approved, decision P1)`

## Risks and Rollback

- **Known risks:** Install at the SDK-resolved versions; `expo-document-picker` and `expo-file-system` need a development build on Android.
- **Rollback strategy:** Revert the files and the package changes.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (round 2, Deep tier; round 1 BLOCKED on 4 findings, all resolved: cache copy deleted on >300 MiB rejection, card refresh after import, no Web auto-start after consent, source_type_code in detail).
