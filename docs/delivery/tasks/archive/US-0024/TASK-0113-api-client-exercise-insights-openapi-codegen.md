# TASK-0113: API Client: Export OpenAPI & Regenerate @elumia/api-client for Exercise Insights

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0113`
- **Tracking Issue:** `#172`
- **Parent User Story:** `US-0024` (`#169`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `packages/api-client`
- **Dependencies:** `TASK-0112`
- **Size estimate:** `3 files / ~0 lines`

## Technical Objective

Export the OpenAPI 3.1 specification and regenerate, build, and typecheck `@elumia/api-client` so `getExerciseInsights` and `listExerciseHistory` and their DTOs are available to `apps/mobile/` (`AC-12`). Generated output only.

## File Scope

- **Files to read before starting:**
  - [packages/api-client/README.md](../../../../../packages/api-client/README.md)
  - [us-0024-exercise-insights.md](../../../../designs/features/us-0024-exercise-insights.md) — Section 2.1 (lines 96–108) and Section 3 (lines 208–212)
- **Files to create / modify:**
  - Regenerate `packages/api-client/openapi.json`
  - Regenerate `packages/api-client/src/generated/sdk.gen.ts`, `packages/api-client/src/generated/types.gen.ts` (and `index.ts` if the generator rewrites it)
- **Files NOT to touch:** `apps/api/src/**`, `apps/mobile/**`, `packages/api-client/package.json`, `pnpm-lock.yaml`.

## Execution Plan

1. Run `uv run --directory apps/api python scripts/export_openapi.py`.
2. Run `pnpm --filter @elumia/api-client run generate`, `run build`, and `run typecheck`.
3. Confirm both operations are exported and the drift check passes.

## Verification and Test Plan

- **Commands to run:**
  - `uv run --directory apps/api python scripts/export_openapi.py --check`
  - `pnpm --filter @elumia/api-client run build`
  - `pnpm --filter @elumia/api-client run typecheck`
  - `pnpm run typecheck:mobile`
- **Expected verification outcomes:** zero drift; the client builds and exports `getExerciseInsights` and `listExerciseHistory`; the mobile typecheck stays green; existing operations unchanged (additive diff).

## Security and Data Impact

- **Data / Auth / Storage:** `none` (generated types only).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** manual edits to `src/generated/` violate the package invariants; regenerate only through the scripts.
- **Rollback strategy:** revert `openapi.json` and `src/generated/*`.

## Review

- [x] Independent review verdict: `PASS` (Round 1; no findings).
