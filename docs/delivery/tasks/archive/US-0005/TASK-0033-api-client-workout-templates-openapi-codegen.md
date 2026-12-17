# TASK-0033: Export Updated OpenAPI 3.1 Schema and Regenerate/Build @elumia/api-client for Workout Templates

- **ID:** `TASK-0033`
- **Tracking Issue:** `#53`
- **Parent User Story:** `US-0005` (`#49`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `packages/api-client`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0032`

## Technical Objective

Synchronize the shared client with the API of `TASK-0031` and `TASK-0032` (Section 3 of [us-0005-workout-templates.md](../../../../designs/features/us-0005-workout-templates.md)). Covers the contract part of `AC-16`.

## File Scope

- **Files to read before starting:** `packages/api-client/README.md`, `apps/api/AGENTS.md`, `apps/api/scripts/export_openapi.py`, `apps/mobile/src/features/workouts/__tests__/workouts-flow.test.tsx`, `docs/designs/features/us-0005-workout-templates.md` (Section 3)
- **Files to create / modify:**
  - Regenerate `packages/api-client/openapi.json`
  - Regenerate `packages/api-client/src/generated/**` (generator only, never by hand)
  - Modify `apps/mobile/src/features/workouts/__tests__/workouts-flow.test.tsx` (only `template_id: null` in typed session fixtures, which the new response field requires)
- **Files NOT to touch:** `apps/api/src/**`, other files in `apps/mobile/**`, `packages/api-client/package.json`, `pnpm-lock.yaml`

## Execution Plan

1. Export OpenAPI, then generate, build, and typecheck the client.
2. Update the typed session fixture.
3. Run the drift check and the mobile checks.

## Verification and Test Plan

- **Commands to run:**
  - `uv run --directory apps/api python scripts/export_openapi.py`
  - `pnpm --filter @elumia/api-client run generate`
  - `pnpm --filter @elumia/api-client run build`
  - `pnpm --filter @elumia/api-client run typecheck`
  - `uv run --directory apps/api python scripts/export_openapi.py --check`
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:**
  - No OpenAPI drift.
  - The client exports `listWorkoutTemplates`, `createWorkoutTemplate`, `getWorkoutTemplate`, `updateWorkoutTemplate`, and `deleteWorkoutTemplate`.
  - Session changes are additive and mobile checks pass.

## Security and Data Impact

- **Data / Auth / Storage:** `none` (generated contract only).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Unrelated generator output changes; inspect the diff for anything outside the template and session models.
- **Rollback strategy:** Revert the generated files and the fixture, then rebuild.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `approved` (Deep, isolated context, 2026-12-17; no findings).
