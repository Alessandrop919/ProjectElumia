# TASK-0127: API Client: Export OpenAPI and Regenerate @elumia/api-client for the Weekly Briefing

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0127`
- **Tracking Issue:** `#198`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `packages/api-client`
- **Dependencies:** `TASK-0121`, `TASK-0126`
- **Size estimate:** `4 files / ~0 lines`

## Technical Objective

Export the OpenAPI schema and regenerate the client so that `getWeeklyObservatoryBriefing` and the two profile targets reach `apps/mobile/` (`AC-13`). Generated output only. The two exports in the design's *Order of work* happen here, so that each task stays in one area.

## File Scope

- **Files to read before starting:**
  - [packages/api-client/README.md](../../../../../packages/api-client/README.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 2.1 (lines 177–180) and Section 3 (lines 349–351)
- **Files to create / modify:**
  - Regenerate `packages/api-client/openapi.json`
  - Regenerate `packages/api-client/src/generated/sdk.gen.ts`, `types.gen.ts`, and `index.ts`
- **Files NOT to touch:** `apps/**`, `packages/api-client/package.json`, `pnpm-lock.yaml`; never edit generated code by hand.

## Execution Plan

1. Export the schema.
2. Generate, build, and typecheck the client.
3. Confirm that the diff is additive and the drift check passes.

## Verification and Test Plan

- **Commands to run:** `uv run --directory apps/api python scripts/export_openapi.py`, then the same with `--check`; `pnpm --filter @elumia/api-client run generate`, `run build`, `run typecheck`; `pnpm run typecheck:mobile`.
- **Expected verification outcomes:**
  - Zero drift; the new operation and its types are exported.
  - Both targets are optional in the generated response type, so existing mobile fixtures still compile.

## Security and Data Impact

- **Data / Auth / Storage:** `none` (generated types only).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** manual edits to generated files; use the scripts only.
- **Rollback strategy:** revert `openapi.json` and `src/generated/*`.

## Review

- [x] Independent review verdict: `PASS` (no findings).
