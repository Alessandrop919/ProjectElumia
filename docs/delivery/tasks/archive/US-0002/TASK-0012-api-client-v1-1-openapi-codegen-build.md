# TASK-0012: Export Updated OpenAPI 3.1 Schema and Regenerate `@elumia/api-client`

- **ID:** `TASK-0012`
- **Tracking Issue:** `#18`
- **Parent User Story:** [US-0002](../../../../requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`#15`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `packages/api-client`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** [TASK-0011](TASK-0011-api-dicebear-avatar-theme-endpoints-tests.md) (`#17`)

## Technical Objective

Implement Wave 3 of [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md): deterministically export FastAPI's updated OpenAPI 3.1 specification (`avatar_url`, `theme_mode`, `accent_color` on `ProfileResponse` and `ProfileUpsertRequest`) to `packages/api-client/openapi.json`, regenerate TypeScript client types and operations via `@hey-api/openapi-ts` into `packages/api-client/src/generated/`, and compile `packages/api-client/dist/` so `apps/mobile/` consumes the single-source-of-truth contract with zero manual DTOs.

## File Scope

- **Files to read before starting:**
  - [AGENTS.md](../../../../../AGENTS.md)
  - `packages/api-client/README.md`
  - [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md) (Shared API Contract + Wave 3)
  - [ADR-0002-session-persistence-web-client-contract.md](../../../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md)
  - [US-0002-app-shell-avatar-theme.md](../../../../requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`AC-6`)
  - `packages/api-client/package.json`
  - `packages/api-client/openapi-ts.config.ts`
  - `packages/api-client/src/index.ts`
- **Files to create / modify:**
  - `packages/api-client/openapi.json` (modify via `export_openapi.py`)
  - `packages/api-client/src/generated/**` (modify via `openapi-ts` codegen)
  - *(Local gitignored build output updated via `build`: `packages/api-client/dist/**`)*
- **Files NOT to touch:**
  - `packages/api-client/package.json`, `packages/api-client/tsconfig.json`, `packages/api-client/openapi-ts.config.ts`, `packages/api-client/src/index.ts` (unless a new re-export is strictly needed), `apps/api/**`, `apps/mobile/**` (updated in `TASK-0013`), `supabase/**`, `pnpm-lock.yaml`, `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`.

## Execution Plan

1. **Export updated OpenAPI 3.1 schema from `apps/api/`:**
   - Run `uv run --directory apps/api python scripts/export_openapi.py` from the repository root so `packages/api-client/openapi.json` includes `avatar_url`, `theme_mode`, and `accent_color` on `ProfileResponse` and `ProfileUpsertRequest`.
2. **Regenerate `@elumia/api-client` TypeScript sources:**
   - Run `pnpm --filter @elumia/api-client run generate` to regenerate `packages/api-client/src/generated/` without introducing any hand-written wrapper or manual DTO duplication.
3. **Compile `dist/` and verify package typecheck & drift check:**
   - Run `pnpm --filter @elumia/api-client run build`, `pnpm --filter @elumia/api-client run typecheck`, and `uv run --directory apps/api python scripts/export_openapi.py --check`.
   - *(Note: `pnpm run typecheck:mobile` is intentionally executed in `TASK-0013` once existing `MeResponse` test fixtures in `apps/mobile/` are updated with the 3 new required `ProfileResponse` fields.)*

## Verification and Test Plan

- **Commands to run (from repository root):**
  - `uv run --directory apps/api python scripts/export_openapi.py --check`
  - `pnpm --filter @elumia/api-client run build`
  - `pnpm --filter @elumia/api-client run typecheck`
- **Expected verification outcomes:**
  - `openapi.json` matches `app.openapi()` with zero drift (`--check` exits `0`).
  - `packages/api-client/src/generated/types.gen.ts` exposes required `avatar_url`, `theme_mode`, and `accent_color` on `ProfileResponse` and optional counterparts on `ProfileUpsertRequest`.
  - `build` emits ESM + `.d.ts` artifacts into gitignored `packages/api-client/dist/` and `typecheck` exits `0`.
  - Satisfies `US-0002` `AC-6` OpenAPI contract integrity.

## Security and Data Impact

- **Data / Auth / Storage:** `none` (compile-time OpenAPI schema export and TypeScript SDK code generation only; requires zero `.env` secrets).
- **Dependencies introduced:** `none`.

## Risks and Rollback

- **Known risks:** Forgetting to run `pnpm --filter @elumia/api-client run build` after `generate` leaves stale `.d.ts` files in gitignored `packages/api-client/dist/`, which would cause downstream `apps/mobile` typecheck failures in `TASK-0013`.
- **Rollback strategy:** `git checkout -- packages/api-client/openapi.json packages/api-client/src/generated` and re-run `pnpm --filter @elumia/api-client run build`.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion (pending final Human Gate: commit / push / PR).
- `[x]` Independent review completed: `APPROVED` (2026-12-13, isolated Economy-tier `flash` reviewer; 0 blocking findings; zero OpenAPI drift, zero manual DTOs, `dist/` built and `typecheck` passing).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md) (`2026-12-13`).
