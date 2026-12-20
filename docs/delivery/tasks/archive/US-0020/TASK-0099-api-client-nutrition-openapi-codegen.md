# TASK-0099: API Client: Export OpenAPI 3.1 & Regenerate @elumia/api-client for Nutrition

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0099`
- **Tracking Issue:** `#153`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `packages/api-client`
- **Dependencies:** `TASK-0098`
- **Size estimate:** `3 files / ~0 lines`

## Technical Objective

Export the updated FastAPI OpenAPI 3.1 specification (zero hand-written lines; generated output only) and regenerate, build, and typecheck `@elumia/api-client` so all 20 nutrition operations (`getNutritionTargets` through `applySavedMeal`) and their DTOs are available to `apps/mobile/` with zero manual DTO duplication (`AC-12`).

## File Scope

- **Files to read before starting:**
  - [packages/api-client/README.md](../../../../../packages/api-client/README.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 2.3 (operation IDs; lines 513–539) & Section 3 (lines 586–591)
- **Files to create / modify:**
  - Regenerate `packages/api-client/openapi.json`
  - Regenerate `packages/api-client/src/generated/sdk.gen.ts`
  - Regenerate `packages/api-client/src/generated/types.gen.ts`
- **Files NOT to touch:** `apps/api/src/**`, `apps/mobile/**`, `packages/api-client/package.json`, `pnpm-lock.yaml`.

## Execution Plan

1. Run `uv run --directory apps/api python scripts/export_openapi.py` to update `packages/api-client/openapi.json`.
2. Run `pnpm --filter @elumia/api-client run generate`, `pnpm --filter @elumia/api-client run build`, and `pnpm --filter @elumia/api-client run typecheck`.
3. Verify zero drift with `uv run --directory apps/api python scripts/export_openapi.py --check` and confirm all 20 nutrition `operation_id` functions are exported.

## Verification and Test Plan

- **Commands to run:**
  - `uv run --directory apps/api python scripts/export_openapi.py --check`
  - `pnpm --filter @elumia/api-client run build`
  - `pnpm --filter @elumia/api-client run typecheck`
  - `pnpm run typecheck:mobile`
- **Expected verification outcomes:** Zero OpenAPI drift; `@elumia/api-client` builds and typechecks cleanly exposing all 20 nutrition SDK functions; `apps/mobile` typecheck remains green.

## Security and Data Impact

- **Data / Auth / Storage:** `none` (generated TypeScript client types only).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Manual edits to `src/generated/` violate `packages/api-client/README.md` invariants; regenerate exclusively via the CLI scripts.
- **Rollback strategy:** Revert `packages/api-client/openapi.json` and `packages/api-client/src/generated/*`.

## Review

- [x] Independent review verdict: `PASS` (README Interface sync judged intended: planned in TASK-0109; generated `index.ts` also regenerated).
