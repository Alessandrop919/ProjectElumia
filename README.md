# ProjectElumia Blueprint

## System Overview

Monorepo for **ProjectElumia**. The repository currently provides the verified technical scaffold alongside the governance and multi-agent delivery architecture based on the Elephant-Goldfish Model (EGM); **the product vision and domain features have not been defined yet** (canonical target location: `docs/product/PRODUCT_BRIEF.md`).

The approved baseline stack comprises:
- **Mobile / web client (`apps/mobile/`):** React Native `0.88.1`, Expo SDK `~58.1.0`, TypeScript `~6.0.3`, Expo Router `~58.0.33`, ESLint `^9.39.5` (`eslint-config-expo` `~58.0.4`).
- **Backend API (`apps/api/`):** Python `>=3.13` (`uv`, `uv_build`), FastAPI, Pydantic Settings, Ruff, Pytest.
- **Data, authentication, and storage (`supabase/`):** Local/cloud Supabase — PostgreSQL `17`, Supabase Auth, Supabase Storage.
- **Planned shared packages (`packages/api-client/`):** workspace directory registered in `pnpm-workspace.yaml`, currently empty until API contracts are approved.

**Explicit initial-phase exclusions:** Redis, dedicated asynchronous workers, and microservices are excluded from the initial architecture unless explicitly approved through an `Accepted` ADR.

## Local Interface & Invariants

- `[package.json:name="ProjectElumia"]` — Private root monorepo manifest (`private = true`, `type = "module"`, `devDependencies.supabase = "^3.4.0"`).
- `[package.json:packageManager="pnpm@12.23.0"]` / `[package.json:devEngines.packageManager]` — Enforces `pnpm` `12.23.0` with `onFail = "error"` (no automatic silent package manager downloads).
- `[package.json:scripts]` — Root convenience scripts targeting the mobile workspace: `lint:mobile` (`pnpm --filter mobile run lint`) and `typecheck:mobile` (`pnpm --filter mobile exec tsc --noEmit`).
- `[pnpm-workspace.yaml:packages]` — Monorepo workspace globs: `"apps/*"` and `"packages/*"`.
- [AGENTS.md](./AGENTS.md) — Permanent repository rules for AI agents and collaborators (English-only repository standard, source-of-truth hierarchy, implementation boundaries, security, dependency governance, and human approval gates).

## Subdirectories & System Boundaries

- `apps`: [./apps/README.md](./apps/README.md) — Container for executable monorepo applications:
  - `apps/api`: [./apps/api/README.md](./apps/api/README.md) — Python 3.13 / FastAPI backend managed with `uv` (`src/api/main.py` exposing `GET /health`, verified by `tests/test_health.py`).
  - `apps/mobile`: [./apps/mobile/README.md](./apps/mobile/README.md) — Expo / React Native / TypeScript client governed locally by [./apps/mobile/AGENTS.md](./apps/mobile/AGENTS.md) (`src/` and `scripts/` currently hold only the temporary `create-expo-app` starter, excluded from permanent component contracts).
- `packages/api-client` *(planned, empty)*: workspace placeholder declared by `[pnpm-workspace.yaml:packages]`, containing no files until API contracts are defined.
- `supabase`: local Supabase CLI configuration in [./supabase/config.jsonc](./supabase/config.jsonc) (`project_id = "ProjectElumia"`, PostgreSQL `17`, Auth, Storage, `db.seed.enabled = false`); `migrations/`, `snippets/`, and `tests/` are currently empty.
- `docs`: governance, product, requirements, design, architecture, delivery, and tooling documentation indexed in [./docs/INDEX.md](./docs/INDEX.md) (including [AGENT_WORKFLOW.md](./docs/delivery/AGENT_WORKFLOW.md), [DEFINITION_OF_READY.md](./docs/delivery/DEFINITION_OF_READY.md), [DEFINITION_OF_DONE.md](./docs/delivery/DEFINITION_OF_DONE.md), and [AGENT_TOOLING.md](./docs/operations/AGENT_TOOLING.md)).
- `.agents/skills`: workspace agent skills (`github-task-planner`, `github-task-runner`) synchronizing `docs/delivery/tasks/` with GitHub Issues and the **ProjectElumia Delivery** GitHub Project v2 Kanban board.
- `.github`: Pull Request template ([pull_request_template.md](./.github/pull_request_template.md)) and Issue form templates (`ISSUE_TEMPLATE/user_story.yml`, `ISSUE_TEMPLATE/task.yml`).

## Global Invariants

- `[AGENTS.md]` — All repository files, documentation, `AGENTS.md` files, `README.md` contracts, templates, and code comments must be written in **English**.
- `[AGENTS.md]` / `[.gitignore]` — Introducing `package-lock.json` or `yarn.lock` is prohibited; use `pnpm` at the root, `npx expo install <package>` in `apps/mobile/`, and `uv` in `apps/api/`, always after explicit human approval for new or upgraded dependencies.
- `[AGENTS.md]` — Implementation agents must not autonomously modify approved documents in `docs/product/`, `docs/requirements/`, `docs/designs/`, or `docs/architecture/`, nor invent unapproved requirements, endpoints, or domain entities; all user stories (`US-NNNN`) trace back to the canonical `docs/product/PRODUCT_BRIEF.md`.
- `[AGENTS.md]` / `[.gitignore]` / `[supabase/.gitignore]` — Creating, reading to expose, logging, or committing `.env` or `.env.*` files (except `.env.example`), secrets, Supabase service-role keys, or contents of `supabase/.temp/` is prohibited.
- `[AGENTS.md]` — Every future PostgreSQL table, Storage bucket, or API endpoint accessing user data must enforce least privilege (Supabase Auth + PostgreSQL RLS + Storage policies + Pydantic/FastAPI payload validation).
- `[AGENTS.md]` — No `git commit`, `git push`, or destructive Git command may be executed without explicit user instruction.

## Global Side Effects

- `None` at the integrated application level in the current scaffold state (no active runtime communication between `apps/mobile`, `apps/api`, and `supabase`, and no SQL migrations applied yet).

## System Verification

- **Root (`package.json`):** `pnpm run lint:mobile` and `pnpm run typecheck:mobile`.
- **Backend (`apps/api/`):** run `uv run ruff check` and `uv run pytest` from `apps/api/`.
- **Mobile (`apps/mobile/`):** run `npx expo lint` and `npx tsc --noEmit` from `apps/mobile/` (run `npx expo customize tsconfig.json` once on a fresh clone if gitignored `expo-env.d.ts` has not been generated yet).

### Deferred Pre-Feature Test Tooling

1. **Mobile unit test runner (`apps/mobile/`):** no Jest/`jest-expo` test runner is configured yet while `apps/mobile/src/` still holds temporary starter demo code; to be added upon human approval when the starter is reset for approved product features.
2. **Database SQL tests (`supabase/tests/`):** currently empty; pgTAP / SQL migration checks will be added once initial database schemas and RLS policies are approved.
