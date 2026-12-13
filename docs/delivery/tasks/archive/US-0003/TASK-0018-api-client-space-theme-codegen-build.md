# TASK-0018: Export Updated OpenAPI 3.1 Schema and Regenerate `@elumia/api-client`

- **ID:** `TASK-0018`
- **Tracking Issue:** `#27`
- **Parent User Story:** `US-0003` (`#24`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `packages/api-client`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0017`

## Technical Objective

Re-export FastAPI's OpenAPI 3.1 contract reflecting `dark_theme` and `light_theme`, regenerate `@elumia/api-client` using `@hey-api/openapi-ts`, and compile `packages/api-client/dist/` so `apps/mobile/` consumes strictly typed models with zero manual DTOs.

## File Scope

- **Files to read before starting:** `AGENTS.md`, `packages/api-client/README.md`, `packages/api-client/package.json`
- **Files to create / modify:**
  - Regenerate `packages/api-client/openapi.json`
  - Regenerate `packages/api-client/src/generated/**`
  - Rebuild `packages/api-client/dist/**` (gitignored build output)
- **Files NOT to touch:** `supabase/**`, `apps/api/**`, `apps/mobile/**`, `packages/api-client/package.json`

## Execution Plan

1. Export the updated OpenAPI 3.1 schema from `apps/api` into `packages/api-client/openapi.json` using the repository's documented export script.
2. Run `@hey-api/openapi-ts` codegen in `packages/api-client` to regenerate `src/generated/`.
3. Build `@elumia/api-client` (`pnpm --filter @elumia/api-client run build`) and verify `ProfileResponse` and `ProfileUpsertRequest` expose `dark_theme` and `light_theme` (and no `accent_color`).

## Verification and Test Plan

- **Commands to run:** `pnpm --filter @elumia/api-client run generate` (or documented export+codegen scripts in `packages/api-client/package.json`) and `pnpm --filter @elumia/api-client run build`.
- **Expected verification outcomes:** Clean TypeScript compilation to `packages/api-client/dist/` with updated `DarkTheme` / `LightTheme` unions matching `apps/api` (`US-0003` AC-2).

## Security and Data Impact

- **Data / Auth / Storage:** `none` (client type generation only).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Stale `dist/` causes downstream TypeScript errors in `apps/mobile/`.
- **Rollback strategy:** Restore `packages/api-client/openapi.json` and `packages/api-client/src/generated/` prior to commit.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- `[x]` Independent review completed: `PASS` (isolated Standard/`flash` review; zero blocking findings).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md).
