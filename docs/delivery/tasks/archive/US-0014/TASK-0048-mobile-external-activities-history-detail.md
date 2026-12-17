# TASK-0048: Mobile External Activities in History & Read-only Detail

- **ID:** `TASK-0048`
- **Tracking Issue:** `#77`
- **Parent User Story:** `US-0014` (`#68`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0045`

## Technical Objective

Implement Section 4.4 of [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md): `HistoryPanel` uses `listActivityHistory`, External Activity items with the Samsung Health badge, an offset-aware time helper, and the read-only detail screen. Covers `AC-10` to `AC-12`, `AC-16`, `AC-17`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/src/features/workouts/HistoryPanel.tsx`, `apps/mobile/src/features/workouts/units.ts`, `apps/mobile/src/features/workouts/__tests__/workouts-catalog-history.test.tsx`, `docs/designs/DESIGN_SYSTEM.md`, [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) (Section 4.4)
- **Files to create / modify:**
  - Modify `apps/mobile/src/features/workouts/HistoryPanel.tsx`
  - Create `apps/mobile/src/app/(app)/workouts/external/[id].tsx`
  - Create `apps/mobile/src/features/health/ExternalActivityDetail.tsx`, `activity-labels.ts`, `format-offset-time.ts`
  - Create `apps/mobile/src/features/health/__tests__/external-history.test.tsx` and `format-offset-time.test.ts`
  - Modify existing history tests only where the changed data source requires it
- **Files NOT to touch:** import-flow files of `TASK-0047`, `IntegrationsScreen.tsx`, `apps/api/**`, `packages/**`

## Execution Plan

1. Switch the history query to `listActivityHistory` with the same filter and paging; Elumia items render unchanged.
2. Add the External Activity row, labels (including `Other activity`), and distance via `units.ts`.
3. Add the offset time helper and the detail screen with `—` for `null` and no actions.
4. Add tests.

## Verification and Test Plan

- **Commands to run:** `npx tsc --noEmit`, `npx expo lint`, `npx jest` (from `apps/mobile/`; build `@elumia/api-client` first)
- **Expected verification outcomes:**
  - Mixed rendering and paging; the label and badge; distance in both unit systems; time shown at the record's offset including a negative offset and a date rollover.
  - Detail shows every projected value, `—` for `null`, and has no edit, duplicate, save-as-template, or delete action.
  - Existing history, template, and summary tests pass.

## Security and Data Impact

- **Data / Auth / Storage:** Display only; consumes the Elumia API.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Changing the history data source could regress filters and paging; covered by existing tests.
- **Rollback strategy:** Revert the files.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (round 2, Deep tier; round 1 BLOCKED on 4 findings, all resolved: cache copy deleted on >300 MiB rejection, card refresh after import, no Web auto-start after consent, source_type_code in detail).
