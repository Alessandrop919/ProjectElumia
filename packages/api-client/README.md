# api-client (`packages/api-client`)

## Overview

Internal TypeScript API client workspace package (`@elumia/api-client`) for the `ProjectElumia` monorepo, registered in `[../../pnpm-workspace.yaml:packages]` and consumed by `apps/mobile/` via `workspace:*`. Provides strictly typed `fetch`-based SDK functions and OpenAPI 3.1 models generated from `apps/api/` using `@hey-api/openapi-ts` per [../../docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md](../../docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md).

## Interface

- `[package.json:name="@elumia/api-client"]` — Private ESM workspace package (`version = "0.1.0"`, `type = "module"`, `main = "./dist/index.js"`, `types = "./dist/index.d.ts"`, `exports["."]`, `files = ["dist"]`).
- `[package.json:scripts]` — `generate` (`"openapi-ts"`), `build` (`"tsc -p tsconfig.json"`), `typecheck` (`"tsc -p tsconfig.json --noEmit"`).
- `[package.json:devDependencies]` — `@hey-api/openapi-ts` (`"^0.99.0"`), `typescript` (`"~6.0.3"`).
- `[openapi.json]` — Deterministically exported FastAPI OpenAPI 3.1 schema produced by [../../apps/api/scripts/export_openapi.py](../../apps/api/scripts/export_openapi.py) covering `GET /health`, `GET /v1/me` (`getMe`), `PUT /v1/me/profile` (`upsertMyProfile`), `ProfileResponse` / `ProfileUpsertRequest` fields (`avatar_url`, `theme_mode`, `dark_theme`, `light_theme`), and canonical `ErrorResponse` / `ErrorDetail` models.
- `[openapi-ts.config.ts]` — `@hey-api/openapi-ts` configuration (`input: './openapi.json'`, `output: './src/generated'`, plugins `['@hey-api/typescript', '@hey-api/sdk', '@hey-api/client-fetch']`).
- `[src/index.ts]` — Public entrypoint re-exporting all generated SDK functions (`getMe`, `upsertMyProfile`, `healthCheckHealthGet`) and generated types (`MeResponse`, `ProfileResponse` including `avatar_url: string`, `theme_mode: 'system' | 'light' | 'dark'`, `dark_theme: 'umbra' | 'betelgeuse' | 'cassiopeia' | 'europa' | 'kepler'`, and `light_theme: 'aphelion' | 'solstice' | 'lyra' | 'aurora' | 'ares'`, `ProfileUpsertRequest` with optional `avatar_url`, `theme_mode`, `dark_theme`, `light_theme`, `ErrorResponse`, `ErrorDetail`, plus per-operation data/error/response types) from `./generated`, alongside `client`, `createClient`, `createConfig`, and client types.
- `[tsconfig.json]` — Strict TypeScript compiler configuration (`target = "ES2022"`, `module = "ESNext"`, `moduleResolution = "Bundler"`, `strict = true`, `declaration = true`, `rootDir = "src"`, `outDir = "dist"`).

## Invariants

- **Generated code boundary:** files under `src/generated/` are auto-generated from `[openapi.json]`; never edit them manually — re-export `[openapi.json]` from `apps/api/` and re-run `pnpm --filter @elumia/api-client run generate`.
- **Fresh-clone `dist/` build prerequisite:** `dist/` is gitignored; `pnpm --filter @elumia/api-client run build` must be executed on a fresh clone (and after any codegen update) before running `apps/mobile/` typecheck, lint, Jest tests, or Metro bundling.
- **Transport & secret neutrality:** uses standard `fetch` (`@hey-api/client-fetch`) with no hardcoded environment URLs or credentials; consumers configure `baseUrl` and Bearer auth interceptors at runtime (see [../../apps/mobile/src/lib/api.ts](../../apps/mobile/src/lib/api.ts)).

## Side Effects

- `pnpm --filter @elumia/api-client run generate` overwrites `src/generated/`.
- `pnpm --filter @elumia/api-client run build` writes compiled JavaScript, `.d.ts` declarations, and source maps to gitignored `dist/`.
- At runtime, generated SDK functions issue HTTP requests via `fetch` to the configured `baseUrl`.

## Verification

From the repository root:

- Check OpenAPI contract drift against `apps/api/`:
  ```bash
  uv run --directory apps/api python scripts/export_openapi.py --check
  ```
- Regenerate, build `dist/`, and typecheck:
  ```bash
  uv run --directory apps/api python scripts/export_openapi.py
  pnpm --filter @elumia/api-client run generate
  pnpm --filter @elumia/api-client run build
  pnpm --filter @elumia/api-client run typecheck
  ```
