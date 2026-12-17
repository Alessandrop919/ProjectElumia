# TASK-0045: OpenAPI Export & @elumia/api-client Regeneration for Health Data Operations

- **ID:** `TASK-0045`
- **Tracking Issue:** `#74`
- **Parent User Story:** `US-0014` (`#68`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `packages/api-client`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0044`

## Technical Objective

Re-export the OpenAPI spec and regenerate `@elumia/api-client` per Section 3 of [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) and the package README. Ensure `importSamsungHealthExercises` sends raw CSV text with `Content-Type: text/csv`.

## File Scope

- **Files to read before starting:** `packages/api-client/README.md`, `apps/api/scripts/export_openapi.py`, `packages/api-client/openapi-ts.config.ts`, [us-0014-samsung-health-export-import.md](../../../../designs/features/us-0014-samsung-health-export-import.md) (Section 3)
- **Files to create / modify:**
  - Regenerate `packages/api-client/openapi.json`
  - Regenerate `packages/api-client/src/generated/**` (generator only, never by hand)
  - Modify `packages/api-client/src/index.ts` only if a pass-through body serializer is required
  - Modify `apps/mobile/src/features/workouts/__tests__/*.test.tsx` only where typed fixtures break because of new response types
  - Create `apps/mobile/src/features/workouts/__tests__/health-import-csv-request.test.ts` (CSV request body and header test)
- **Files NOT to touch:** `apps/api/src/**`, other files in `apps/mobile/**`, `packages/api-client/package.json`, `pnpm-lock.yaml`

## Execution Plan

1. Run `export_openapi.py` and the generator per the README.
2. Check how the generated client serializes the `text/csv` body; add a minimal fix only if it is JSON-encoded.
3. Build the package.

## Verification and Test Plan

- **Commands to run:** `uv run python scripts/export_openapi.py --check` (from `apps/api/`), `pnpm --filter @elumia/api-client run build`, `npx tsc --noEmit` and `npx jest` (from `apps/mobile/`)
- **Expected verification outcomes:**
  - OpenAPI check reports no drift; the package builds; mobile typecheck and existing tests pass.
  - A test shows the exact request body and header of the CSV operation (unquoted text, `text/csv`).

## Security and Data Impact

- **Data / Auth / Storage:** none (generated client for existing endpoints).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Generator output serializes the CSV as JSON; the test above covers it.
- **Rollback strategy:** Revert the regenerated files.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (Standard tier; no blocking findings).
