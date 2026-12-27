# TASK-0257: Mobile: replace the Integrations screen

- **ID:** `TASK-0257`
- **Tracking Issue:** `#380`
- **Parent User Story:** `US-0034` (`#372`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0255, TASK-0256`
- **Size estimate:** `4 files / ~290 lines`
- **Planned PR:** 2/3, into `feat/frontend-overhaul`

## Technical Objective

Rebuild `Integrations` with First Light: header with back, status, `Import` (Web and Android, note on iOS), `ImportStatus`, delete `Dialog` with busy and failed states, `Skeleton`, and `LoadError`. Remove `ConfirmModal`, and import `parseApiError` from `@/lib/api-error` in the hook.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0034](../../../../requirements/user-stories/US-0034-first-light-profile-integrations.md) AC-4, AC-5, AC-6, AC-8, `apps/mobile/src/features/health/IntegrationsScreen.tsx`, `apps/mobile/src/features/health/useSamsungImport.ts`, `apps/mobile/README.md`
- **Files to create / modify:** `apps/mobile/src/features/health/IntegrationsScreen.tsx`, `apps/mobile/src/features/health/useSamsungImport.ts`, `apps/mobile/src/features/workouts/ConfirmModal.tsx` (removed), `apps/mobile/README.md` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/features/theme/**`, API, schema, packages, and dependencies

## Execution Plan

1. Rebuild the view with the First Light primitives and `ImportStatus`.
2. Keep delete blocked while importing or with nothing to delete, and keep the data on a failed delete.
3. Remove `ConfirmModal` after checking it has no other importer.
4. Adapt the integrations and import tests and add a failed delete test.
5. Record removed `testID` values here and update the README.

Removed `testID` values: `integrations-screen-dot-matrix` (old screen container); `integrations-samsung-card-corner-tl`, `-header`, `-code`, `-telemetry`, `-body`, `-corner-br` (Observatory card wrapper); `integrations-consent-tag`, `integrations-consent-tag-dot` (telemetry tag); `integrations-error-message`, `integrations-import-error-message`, `integrations-superseded-message` (old error banners); `integrations-delete-confirm-modal`, `integrations-delete-confirm-modal-corner-tl`, `-header`, `-code`, `-body`, `-corner-br` (old `ConfirmModal`).

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All pass; AC-4, AC-5, AC-6, AC-8 covered.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a behavior of the current screen lost in the move.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (one nit on the removed `testID` list, fixed).
