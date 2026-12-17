# ProjectElumia Blueprint

## System Overview

Monorepo for **ProjectElumia**, implementing the **V1 Foundation** ([US-0001](./docs/requirements/user-stories/US-0001-auth-onboarding-profile.md)), **V1.1 Post-Login Shell & Avatar Personalization** ([US-0002](./docs/requirements/user-stories/US-0002-app-shell-avatar-theme.md)), **US-0003 Observatory Design System & Space Themes** ([US-0003](./docs/requirements/user-stories/US-0003-design-system-alignment-space-themes.md)), **US-0004 Workouts Core** ([US-0004](./docs/requirements/user-stories/US-0004-workouts-core.md)), and **US-0005 Workout Templates** ([US-0005](./docs/requirements/user-stories/US-0005-workout-templates.md)) vertical slices anchored to [PRODUCT_BRIEF.md](./docs/product/PRODUCT_BRIEF.md), [DESIGN_SYSTEM.md](./docs/designs/DESIGN_SYSTEM.md), [ADR-0001](./docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md), and [ADR-0002](./docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md).

Approved baseline stack (see workspace manifests for exact versions):
- **Mobile / Web SPA (`apps/mobile/`):** Expo, React Native, TypeScript, Expo Router (`web.output: "single"`, scheme `elumia`), `@supabase/supabase-js`, `@elumia/api-client`, `expo-font` (local `.ttf` fonts), `react-native-svg`, ESLint, and Jest (`jest-expo` + RNTL).
- **Backend API (`apps/api/`):** Python `>=3.13` (`uv`), FastAPI, `pyjwt[crypto]` (`ES256` JWKS), `psycopg_pool` (transaction-scoped RLS), Ruff, and Pytest.
- **Shared API Client (`packages/api-client/`):** `@elumia/api-client` generated from FastAPI's OpenAPI 3.1 schema via `@hey-api/openapi-ts`.
- **Data & Auth (`supabase/`):** PostgreSQL 17 (`app.profiles`, `app.exercises`, `app.workout_sessions`, `app.workout_sets`, `app.workout_templates`, `app.workout_template_sets` + `FORCE ROW LEVEL SECURITY` + `elumia_api`), Supabase Auth (`ES256` JWKS + PKCE), and Supabase Storage (unused; manual binary uploads deferred).

## Local Interface & Invariants

- `[package.json]` — Private root monorepo (`name = "ProjectElumia"`, `type = "module"`, `packageManager = "pnpm@12.23.0"` with `devEngines` `onFail = "error"`, root dev dependency `supabase`).
- `[package.json:scripts]` — `lint:mobile` (`pnpm --filter mobile run lint`) and `typecheck:mobile` (`pnpm --filter mobile exec tsc --noEmit`).
- `[pnpm-workspace.yaml]` — Workspace globs `"apps/*"` and `"packages/*"`.
- [AGENTS.md](./AGENTS.md) — Permanent repository governance (human gates, security/Git rules, English-only standard, stack boundaries, and package manager rules).

## Subdirectories & System Boundaries

- `apps`: [./apps/README.md](./apps/README.md) — Executable monorepo applications:
  - `apps/api`: [./apps/api/README.md](./apps/api/README.md) — FastAPI backend (`/health`, `/v1/me`, `/v1/me/profile`, DiceBear `9.x` allowlist, Space Themes, `/v1/exercises`, `/v1/workouts`, `/v1/workout-templates`, `ES256` JWKS, `psycopg_pool` RLS, OpenAPI export, Pytest suite); local rules in [./apps/api/AGENTS.md](./apps/api/AGENTS.md).
  - `apps/mobile`: [./apps/mobile/README.md](./apps/mobile/README.md) — Expo/RN/Web client (Auth, Onboarding, `(app)` Precision Dock `Home` · `Workouts` · `Profile`, workout logger/history/catalog, workout templates (create, edit, start, save from a session), `Home` weekly summary, 10 Space Themes, `UserAvatar`, `ElumiaLogo`, Core UI primitives, Jest/RNTL tests); local rules in [./apps/mobile/AGENTS.md](./apps/mobile/AGENTS.md).
- `packages/api-client`: [./packages/api-client/README.md](./packages/api-client/README.md) — Generated `@elumia/api-client` TypeScript SDK (`@hey-api/openapi-ts` + `tsc` `dist/` build).
- `supabase`: [./supabase/README.md](./supabase/README.md) — Local/cloud Supabase config, `app.profiles`, Workouts, and Workout Templates + RLS migrations, the 45-exercise catalog seed, and local `seed.sql`; local rules in [./supabase/AGENTS.md](./supabase/AGENTS.md).
- `docs`: Governance, product, requirements, designs, ADRs, delivery, and tooling docs indexed in [./docs/INDEX.md](./docs/INDEX.md).
- `.agents/skills`: Workspace task skills (`github-task-planner`, `github-task-runner`) mirroring `docs/delivery/tasks/` to GitHub Issues and Project v2 (`#1`).
- `.github`: Pull Request ([pull_request_template.md](./.github/pull_request_template.md)) and Issue form templates.

## Global Invariants

- **Dual-plane auth & RLS (`ADR-0001`):** Clients authenticate with Supabase Auth (PKCE + publishable key only) and call `apps/api/` with Bearer JWTs; FastAPI verifies `ES256` JWKS before DB checkout and queries the PostgREST-isolated `app` schema via `elumia_api` (`NOINHERIT NOBYPASSRLS`) + `SET LOCAL ROLE authenticated`.
- **Single API contract (`ADR-0002`):** `apps/api/` OpenAPI 3.1 generates `@elumia/api-client`; `apps/mobile/` consumes generated types with zero manual DTO duplication.
- **Governance & security:** All workspace rules (English-only files, package managers, no secrets/env commits, human gates, excluded infra) are enforced by [AGENTS.md](./AGENTS.md).

## Global Side Effects

- **Supabase (`supabase/`):** `supabase start` / `db reset` runs local Docker services (`127.0.0.1:54321–54324`), applies `migrations/*.sql`, and runs `seed.sql`.
- **API (`apps/api/`):** Fetches JWKS from `SUPABASE_URL/auth/v1/.well-known/jwks.json` and opens a `psycopg_pool` to `DATABASE_URL` during ASGI lifespan.
- **API Client (`packages/api-client/`):** `generate` overwrites `src/generated/`; `build` writes gitignored `dist/`.
- **Mobile/Web (`apps/mobile/`):** Calls Supabase Auth, `apps/api/`, and `https://api.dicebear.com` (`expo-image` cached); persists sessions and `elumia.appearance.v2` in `expo-secure-store` (native) or `window.localStorage` (web).

## Fresh-Clone Setup & System Verification

### Fresh-Clone Prerequisites (from repo root)

1. Enable the protected-`main` hooks in [`.githooks/`](.githooks/) (local Git config, not carried by `git clone`): `git config core.hooksPath .githooks`
2. Install JS/TS dependencies: `pnpm install`
3. Generate local ES256 signing key (UTF-8 without BOM):
   - PowerShell: `pnpm exec supabase gen signing-key --algorithm ES256 | Out-File -FilePath supabase/signing_keys.json -Encoding utf8NoBOM`
   - POSIX: `pnpm exec supabase gen signing-key --algorithm ES256 > supabase/signing_keys.json`
4. Copy `apps/api/.env.example` -> `apps/api/.env` and `apps/mobile/.env.example` -> `apps/mobile/.env` (populate the local publishable key from `pnpm exec supabase status`).
5. Build `@elumia/api-client` `dist/` before mobile checks: `pnpm --filter @elumia/api-client run build`
6. Generate gitignored `apps/mobile/expo-env.d.ts` once if missing: `pnpm --filter mobile exec npx expo customize tsconfig.json`

### Verification Commands

- **Supabase (repo root):** `pnpm exec supabase start` && `pnpm exec supabase db reset`
- **Backend (`apps/api/`):** `uv run ruff check` && `uv run pytest -rs`
- **API Client (repo root):** `uv run --directory apps/api python scripts/export_openapi.py --check`, `pnpm --filter @elumia/api-client run build`, `pnpm --filter @elumia/api-client run typecheck`
- **Mobile (repo root):** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`

### Deferred Test Tooling

1. **Database SQL tests (`supabase/tests/`):** `pgTAP` is not yet configured; DB invariants are verified via `apps/api/tests/test_rls_integration.py`.
2. **Browser E2E automation (Playwright):** deferred pre-CI; CUJs are covered by `jest-expo`/RNTL tests and targeted manual checks against local Supabase + Mailpit.
