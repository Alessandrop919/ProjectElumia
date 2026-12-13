# ProjectElumia Blueprint

## System Overview

Monorepo for **ProjectElumia**. The repository implements the **V1 Foundation**, **V1.1 Post-Login Shell & Avatar Personalization**, and **US-0003 Observatory Design System & Space Theme Alignment** vertical slices anchored to [docs/product/PRODUCT_BRIEF.md](./docs/product/PRODUCT_BRIEF.md) (`Approved`), [US-0001](./docs/requirements/user-stories/US-0001-auth-onboarding-profile.md), [US-0002](./docs/requirements/user-stories/US-0002-app-shell-avatar-theme.md), [US-0003](./docs/requirements/user-stories/US-0003-design-system-alignment-space-themes.md), [DESIGN_SYSTEM.md](./docs/designs/DESIGN_SYSTEM.md), [v1-auth-onboarding-profile.md](./docs/designs/features/v1-auth-onboarding-profile.md), [v1-1-app-shell-avatar-theme.md](./docs/designs/features/v1-1-app-shell-avatar-theme.md), [ADR-0001](./docs/architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md), and [ADR-0002](./docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md) — covering email/password authentication (mandatory email confirmation, PKCE callbacks, password recovery, local sign-out), atomic onboarding, unified `(app)` Precision Dock `Tabs` navigation (`Home` + `Profile`), automatic DiceBear `9.x` PNG avatar generation/restyling with offline initials fallback, local `IBM Plex Sans` + `JetBrains Mono` typography, `ElumiaLogo` (`react-native-svg`), Core UI primitives, and 10 synced Space Themes (5 Dark Observatory + 5 Light Ephemeris) with `elumia.appearance.v2` zero-flash local caching — alongside the Elephant-Goldfish Model (EGM) governance and multi-agent delivery architecture.

The approved baseline stack comprises:
- **Mobile / web client (`apps/mobile/`):** React Native `0.88.1`, Expo SDK `~58.1.0`, TypeScript `~6.0.3`, Expo Router `~58.0.33` (web `output: "single"` SPA, custom scheme `elumia`, `(app)` `expo-router/js-tabs` `Tabs` with Precision Dock), `@supabase/supabase-js`, `expo-font` (local `IBM Plex Sans` + `JetBrains Mono` `.ttf` fonts), `expo-secure-store`, `expo-image`, `expo-symbols`, `expo-status-bar`, `react-native-svg`, `@elumia/api-client`, ESLint `^9.39.5` (`eslint-config-expo` `~58.0.4`), and Jest (`jest-expo` + `@testing-library/react-native`).
- **Backend API (`apps/api/`):** Python `>=3.13` (`uv`, `uv_build`), FastAPI, Pydantic Settings, `pyjwt[crypto]` (`ES256` JWKS verification), `httpx`, `psycopg[binary]` + `psycopg-pool` (transaction-scoped RLS), `tzdata`, Ruff, and Pytest.
- **Shared API client (`packages/api-client/`):** `@elumia/api-client`, generated from FastAPI's OpenAPI 3.1 schema via `@hey-api/openapi-ts` (`@hey-api/client-fetch`).
- **Data, authentication, and storage (`supabase/`):** Local/cloud Supabase — PostgreSQL `17` (`app.profiles` including `avatar_url`, `theme_mode`, `dark_theme`, `light_theme` + `CHECK` constraints + `FORCE ROW LEVEL SECURITY` + `elumia_api` `NOINHERIT NOBYPASSRLS` role), Supabase Auth (`ES256` JWKS + PKCE), and Supabase Storage (unused; manual binary avatar uploads remain deferred).

**Explicit initial-phase exclusions:** Redis, dedicated asynchronous workers, and microservices are excluded from the initial architecture unless explicitly approved through an `Accepted` ADR. Deferred items (manual binary avatar uploads and Supabase Storage buckets/policies, OAuth/MFA, `pgTAP` SQL tests, Playwright E2E, and domain product modules) are not implemented.

## Local Interface & Invariants

- `[package.json:name="ProjectElumia"]` — Private root monorepo manifest (`private = true`, `type = "module"`, `devDependencies.supabase = "^3.4.0"`).
- `[package.json:packageManager="pnpm@12.23.0"]` / `[package.json:devEngines.packageManager]` — Enforces `pnpm` `12.23.0` with `onFail = "error"` (no automatic silent package manager downloads).
- `[package.json:scripts]` — Root convenience scripts targeting the mobile workspace: `lint:mobile` (`pnpm --filter mobile run lint`) and `typecheck:mobile` (`pnpm --filter mobile exec tsc --noEmit`).
- `[pnpm-workspace.yaml:packages]` — Monorepo workspace globs: `"apps/*"` and `"packages/*"`.
- [AGENTS.md](./AGENTS.md) — Permanent repository rules for AI agents and collaborators (English-only repository standard, source-of-truth hierarchy, implementation boundaries, security, dependency governance, and human approval gates).

## Subdirectories & System Boundaries

- `apps`: [./apps/README.md](./apps/README.md) — Container for executable monorepo applications:
  - `apps/api`: [./apps/api/README.md](./apps/api/README.md) — Python 3.13 / FastAPI backend managed with `uv` (`GET /health`, `GET /v1/me`, `PUT /v1/me/profile` with DiceBear `9.x` PNG allowlist validation/reconstruction & Space Theme appearance preferences `theme_mode`, `dark_theme`, `light_theme`, async `ES256` JWKS verifier, `psycopg_pool` transaction-scoped RLS, OpenAPI export script, unit and RLS integration tests).
  - `apps/mobile`: [./apps/mobile/README.md](./apps/mobile/README.md) — Expo / React Native / TypeScript client governed locally by [./apps/mobile/AGENTS.md](./apps/mobile/AGENTS.md) (Auth, Onboarding, unified `(app)` Precision Dock `Tabs` shell with `Home` + `Profile`, `ElumiaLogo` via `react-native-svg`, local `IBM Plex Sans` + `JetBrains Mono` fonts via `expo-font`, Core UI primitives, `UserAvatar` offline fallback, `ThemeProvider` 10-theme `elumia.appearance.v2` zero-flash cache, `AuthProvider` state machine, `@elumia/api-client` integration, and `jest-expo` + RNTL test suite).
- `packages/api-client`: [./packages/api-client/README.md](./packages/api-client/README.md) — Generated `@elumia/api-client` TypeScript SDK (`@hey-api/openapi-ts` + `tsc` `dist/` build) consumed by `apps/mobile/`.
- `supabase`: [./supabase/README.md](./supabase/README.md) — Local/cloud Supabase configuration ([./supabase/config.jsonc](./supabase/config.jsonc)), `app.profiles` + RLS + `elumia_api` SQL migrations (including `avatar_url`, `theme_mode`, `dark_theme`, `light_theme` columns, deterministic SHA-256 backfill, and `CHECK` constraints), and local `seed.sql`.
- `docs`: governance, product, requirements, design, architecture, delivery, and tooling documentation indexed in [./docs/INDEX.md](./docs/INDEX.md) (including [PRODUCT_BRIEF.md](./docs/product/PRODUCT_BRIEF.md), [AGENT_WORKFLOW.md](./docs/delivery/AGENT_WORKFLOW.md), [DEFINITION_OF_READY.md](./docs/delivery/DEFINITION_OF_READY.md), [DEFINITION_OF_DONE.md](./docs/delivery/DEFINITION_OF_DONE.md), and [AGENT_TOOLING.md](./docs/operations/AGENT_TOOLING.md)).
- `.agents/skills`: workspace agent skills (`github-task-planner`, `github-task-runner`) synchronizing `docs/delivery/tasks/` with GitHub Issues and the **ProjectElumia Delivery** GitHub Project v2 Kanban board.
- `.github`: Pull Request template ([pull_request_template.md](./.github/pull_request_template.md)) and Issue form templates (`ISSUE_TEMPLATE/user_story.yml`, `ISSUE_TEMPLATE/task.yml`).

## Global Invariants

- `[AGENTS.md]` — All repository files, documentation, `AGENTS.md` files, `README.md` contracts, templates, and code comments must be written in **English**.
- `[AGENTS.md]` / `[.gitignore]` — Introducing `package-lock.json` or `yarn.lock` is prohibited; use `pnpm` at the root, `npx expo install <package>` in `apps/mobile/`, and `uv` in `apps/api/`, always after explicit human approval for new or upgraded dependencies.
- `[AGENTS.md]` — Implementation agents must not autonomously modify approved documents in `docs/product/`, `docs/requirements/`, `docs/designs/`, or `docs/architecture/`, nor invent unapproved requirements, endpoints, or domain entities; all user stories (`US-NNNN`) trace back to the canonical [docs/product/PRODUCT_BRIEF.md](./docs/product/PRODUCT_BRIEF.md).
- `[AGENTS.md]` / `[.gitignore]` / `[supabase/.gitignore]` — Creating, reading to expose, logging, or committing `.env` or `.env.*` files (except `.env.example`), secrets, Supabase service-role keys, `supabase/signing_keys.json`, or contents of `supabase/.temp/` is prohibited.
- `[AGENTS.md]` / `[ADR-0001]` — Dual-plane auth boundary: clients authenticate directly against Supabase Auth (PKCE + publishable key only) and send Bearer JWTs to `apps/api/`; `apps/api/` verifies `ES256` tokens via JWKS and enforces PostgreSQL `FORCE ROW LEVEL SECURITY` on PostgREST-isolated `app.profiles` through the `elumia_api` (`NOINHERIT NOBYPASSRLS`) role.
- `[AGENTS.md]` — No `git commit`, `git push`, or destructive Git command may be executed without explicit user instruction.

## Global Side Effects

- **Local Supabase (`supabase/`):** `pnpm exec supabase start` and `pnpm exec supabase db reset` run local Docker services (`127.0.0.1:54321–54324`), apply `migrations/*.sql`, and execute `seed.sql`.
- **Backend API (`apps/api/`):** fetches JWKS from `SUPABASE_URL/auth/v1/.well-known/jwks.json` and opens a `psycopg_pool.AsyncConnectionPool` to `DATABASE_URL` during ASGI lifespan.
- **API Client (`packages/api-client/`):** `generate` overwrites `src/generated/` and `build` writes gitignored `dist/` (required before mobile checks on a fresh clone).
- **Mobile/Web Client (`apps/mobile/`):** communicates with Supabase Auth and `apps/api/`, loads static DiceBear `9.x` PNG avatars from `https://api.dicebear.com` via `expo-image` (`memory-disk` cache with local initials fallback), persists sessions and `elumia.appearance.v2` appearance preferences in `expo-secure-store` (native) or `window.localStorage` (web SPA), and handles auth deep links (`elumia://` / web origin).

## System Verification

- **Supabase (`supabase/`, from repo root):** generate `supabase/signing_keys.json` (fresh clone), then run `pnpm exec supabase start` and `pnpm exec supabase db reset`.
- **Backend (`apps/api/`, from `apps/api/`):** `uv run ruff check` and `uv run pytest -rs` (runs unit tests plus RLS integration tests when local Supabase PostgreSQL is reachable; reports any skipped integration tests truthfully).
- **Shared API Client (`packages/api-client/`, from repo root — build `dist/` before mobile checks on a fresh clone):** `uv run --directory apps/api python scripts/export_openapi.py --check`, `pnpm --filter @elumia/api-client run build`, and `pnpm --filter @elumia/api-client run typecheck`.
- **Mobile (`apps/mobile/`, from repo root or `apps/mobile/`):** `pnpm run typecheck:mobile` (`npx tsc --noEmit`), `pnpm run lint:mobile` (`npx expo lint`), and `pnpm --filter mobile run test` (`npx jest`).

### Deferred Test Tooling

1. **Database SQL tests (`supabase/tests/`):** currently empty; `pgTAP` SQL tests remain deferred (`CHECK` constraint, backfill, RLS, trigger, fail-closed role, and cascade-delete invariants are verified via `apps/api/tests/test_rls_integration.py`).
2. **Browser E2E automation (Playwright):** deferred pre-CI; `US-0001`, `US-0002`, and `US-0003` CUJs are covered by `jest-expo`/RNTL tests and targeted manual checks against local Supabase + Mailpit.
