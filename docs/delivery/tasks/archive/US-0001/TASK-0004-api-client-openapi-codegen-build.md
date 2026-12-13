# TASK-0004: Shared `@elumia/api-client` Package, OpenAPI 3.1 Schema Export, `@hey-api/openapi-ts` Codegen, and `dist/` Build

- **ID:** `TASK-0004`
- **Tracking Issue:** `#7`
- **Parent User Story:** [US-0001](../../../../requirements/user-stories/US-0001-auth-onboarding-profile.md) (`#3`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `packages/api-client`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** [TASK-0003](TASK-0003-api-me-endpoints-openapi-tests.md) (`#6`), [ADR-0002](../../../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

## Technical Objective

Implement Wave 3 of [v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md): initialize the `@elumia/api-client` workspace package in `packages/api-client/`, export FastAPI's deterministic OpenAPI 3.1 specification to `packages/api-client/openapi.json`, generate typed TypeScript models and `@hey-api/client-fetch` operations into committed `packages/api-client/src/generated/`, re-export the generated surface from `src/index.ts` without hand-written client wrappers, and compile ESM + `.d.ts` artifacts to gitignored `dist/` via `tsc`.

## File Scope

- **Files to read before starting:**
  - [AGENTS.md](../../../../../AGENTS.md)
  - [v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md) (Shared API Contract + Wave 3 items 15–16)
  - [ADR-0002-session-persistence-web-client-contract.md](../../../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md)
  - `package.json`, `pnpm-workspace.yaml`, `.gitignore`
  - `apps/api/scripts/export_openapi.py`
- **Files to create / modify:**
  - `packages/api-client/package.json` (create)
  - `packages/api-client/tsconfig.json` (create)
  - `packages/api-client/openapi-ts.config.ts` (create)
  - `packages/api-client/openapi.json` (create via `export_openapi.py`)
  - `packages/api-client/src/generated/**` (create via `@hey-api/openapi-ts`, committed to Git)
  - `packages/api-client/src/index.ts` (create)
  - `pnpm-lock.yaml` (modify via `pnpm`)
  - *(Gitignored build output verified locally: `packages/api-client/dist/**`)*
- **Files NOT to touch:**
  - `apps/api/**`, `supabase/**`, `apps/mobile/**`, `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`, root `package.json`.

## Execution Plan

1. **Create `packages/api-client/package.json` & install approved devDependencies:**
   - Configure `"name": "@elumia/api-client"`, `"version": "0.1.0"`, `"private": true`, `"type": "module"`, `"main": "./dist/index.js"`, `"types": "./dist/index.d.ts"`, `"exports": { ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" } }`, `"files": ["dist"]`, and scripts:
     - `"generate": "openapi-ts"`
     - `"build": "tsc -p tsconfig.json"`
     - `"typecheck": "tsc -p tsconfig.json --noEmit"`
   - Install `@hey-api/openapi-ts` and `typescript` via `pnpm --filter @elumia/api-client add -D @hey-api/openapi-ts typescript` (check whether the installed version of `@hey-api/openapi-ts` bundles the fetch client plugin `@hey-api/client-fetch` built-in or requires `@hey-api/client-fetch` explicitly; if bundled built-in in modern `@hey-api/openapi-ts`, use the built-in `'@hey-api/client-fetch'` plugin with zero extra runtime deps).
2. **Create `packages/api-client/tsconfig.json`:**
   - Configure `"target": "ES2022"`, `"module": "ESNext"`, `"moduleResolution": "Bundler"`, `"strict": true`, `"declaration": true`, `"declarationMap": true`, `"sourceMap": true`, `"skipLibCheck": true`, `"rootDir": "src"`, `"outDir": "dist"`, `"include": ["src/**/*.ts"]`.
3. **Export `packages/api-client/openapi.json`:**
   - Run `uv run --directory apps/api python scripts/export_openapi.py` from the repository root and verify `packages/api-client/openapi.json` contains `/health`, `/v1/me`, `/v1/me/profile`, `MeResponse`, `ProfileResponse`, `ProfileUpsertRequest`, and `ErrorResponse`.
4. **Configure `packages/api-client/openapi-ts.config.ts` & run codegen:**
   - Point `input` to `./openapi.json`, `output` to `./src/generated`, and configure the `@hey-api/client-fetch` client plugin.
   - Run `pnpm --filter @elumia/api-client run generate` to populate `packages/api-client/src/generated/`.
5. **Create `packages/api-client/src/index.ts` & compile `dist/`:**
   - Re-export generated types, client instance/factory, and SDK operations from `./generated` (and `./generated/client.gen` if applicable so `apps/mobile` can configure `baseUrl` and request/response interceptors directly without any hand-written wrapper class).
   - Run `pnpm --filter @elumia/api-client run build` and `pnpm --filter @elumia/api-client run typecheck`, verifying `dist/index.js` and `dist/index.d.ts` are emitted and gitignored by root `.gitignore` (`dist/`).

## Verification and Test Plan

- **Commands to run (from repository root):**
  - `uv run --directory apps/api python scripts/export_openapi.py`
  - `pnpm --filter @elumia/api-client run generate`
  - `pnpm --filter @elumia/api-client run build`
  - `pnpm --filter @elumia/api-client run typecheck`
  - `git status --short packages/api-client`
- **Expected verification outcomes:**
  - `openapi.json` and `src/generated/` generate cleanly with zero TypeScript errors; `dist/` compiles cleanly and remains ignored by Git; no `package-lock.json` or `yarn.lock` exists.
  - Satisfies the single-contract-source-of-truth requirement of `PRODUCT_BRIEF.md` (Section 3.3), `US-0001`, and `ADR-0002`.

## Security and Data Impact

- **Data / Auth / Storage:** `none` (client contract codegen only; no hardcoded tokens or environment secrets).
- **Dependencies introduced:** `@hey-api/openapi-ts` and `typescript` (`devDependencies` in `packages/api-client/package.json`), approved by the user on `2026-12-12`.

## Risks and Rollback

- **Known risks:** Modern `@hey-api/openapi-ts` versions ship `@hey-api/client-fetch` inside `@hey-api/openapi-ts` plugins (`plugins: ['@hey-api/client-fetch']`) and keep `client` in `src/generated/client.gen.ts`; ensure `src/index.ts` exports both SDK functions/types and the generated `client` / `createClient` helpers needed by `apps/mobile/src/lib/api.ts` for Bearer and `401` interceptors.
- **Rollback strategy:** Delete `packages/api-client/` contents and restore `pnpm-lock.yaml` via `git checkout -- pnpm-lock.yaml && pnpm install`.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- `[x]` Independent review completed: `PASS` (isolated reviewer verified OpenAPI 3.1 export, `@hey-api/openapi-ts` codegen, `src/index.ts` re-exports, `dist/` build/gitignore, and scope).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md).
