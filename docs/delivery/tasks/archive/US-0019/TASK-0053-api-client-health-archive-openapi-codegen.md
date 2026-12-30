# TASK-0053: API Client: OpenAPI Export & @elumia/api-client Regeneration for Archive Import Operations

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0053`
- **Tracking Issue:** `#86`
- **Parent User Story:** `US-0019` (`#82`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `packages/api-client`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0052`

## Technical Objective

Re-export the OpenAPI spec and regenerate `@elumia/api-client` so the three archive import operations and `archived_record_count` are typed. Covers `AC-12`.

## File Scope

- **Files to read before starting:** `packages/api-client/README.md`, `apps/api/scripts/export_openapi.py`, `packages/api-client/openapi-ts.config.ts`
- **Files to create / modify:**
  - Regenerate `packages/api-client/openapi.json`
  - Regenerate `packages/api-client/src/generated/**` (generator only, never by hand)
  - Modify `apps/mobile/src/**/__tests__/*` only where typed fixtures break because of new types
- **Files NOT to touch:** `apps/api/src/**`, other files in `apps/mobile/**`, `packages/api-client/package.json`, `pnpm-lock.yaml`

## Execution Plan

1. Run the export, the generator and the build as the package README states.
2. Fix only typed test fixtures broken by the new types.

## Verification and Test Plan

- **Commands to run:** `uv run --directory apps/api python scripts/export_openapi.py --check`, `pnpm --filter @elumia/api-client run build`, `pnpm --filter @elumia/api-client run typecheck`, `pnpm run typecheck:mobile`
- **Expected verification outcomes:** no OpenAPI drift; the client builds and exposes the three operations; mobile typecheck passes.

## Security and Data Impact

- **Data / Auth / Storage:** none (generated types only).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** generator output churn unrelated to the change.
- **Rollback strategy:** revert the generated files.

## Operational Checklist (DoR / DoD)

- [ ] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [ ] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS — second pass; first pass BLOCKED on a missing chunk requestBody in OpenAPI (fixed under TASK-0052 in apps/api/src, then regenerated here) and a stale api-client README (updated)`.

## Review Notes

- The chunk `requestBody` fix (`apps/api/src/api/routers/health.py`, `apps/api/src/api/main.py`, new test in `apps/api/tests/test_health_archive_import.py`) belongs to the reopened `TASK-0052`; this task only regenerated the client from it and updated `packages/api-client/README.md`.
