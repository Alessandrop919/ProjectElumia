# ProjectElumia — Permanent Agent Instructions

Permanent repository-wide operational rules for `ProjectElumia`. Provider- and harness-neutral; environment-specific tooling lives in [docs/operations/AGENT_TOOLING.md](docs/operations/AGENT_TOOLING.md).

## Human Approvals (Stop Before Acting)

Stop and wait for explicit user confirmation before:

1. Defining or modifying product goals ([docs/product/PRODUCT_BRIEF.md](docs/product/PRODUCT_BRIEF.md)), requirements, user stories, or scope.
2. Marking an ADR as `Accepted` or introducing components outside the initial stack (Redis, dedicated asynchronous workers, microservices).
3. Adding or upgrading production/dev dependencies or infrastructure tooling.
4. Modifying PostgreSQL schemas, RLS policies, Supabase Auth/Storage configurations, or security rules.
5. Merging a PR, pushing to `main`/`master`, force-pushing, deleting branches, or any history-rewriting or destructive Git command (`rebase`, `reset --hard`, destructive `checkout`/`switch`). Any other non-destructive Git/GitHub operation (for example `fetch`, `switch -c`, `commit`, `push` without force, `gh pr create`/`edit`, issue and comment commands) is allowed without asking; ask only for the operations listed above.

## Hard Prohibitions (Security & Git)

- **Secrets:** never create, read to expose, print in logs, or commit `.env` / `.env.*` (except `.env.example`), API keys, tokens, passwords, or `supabase/.temp/` contents; never expose Supabase `service_role` keys in client apps; never bypass security controls or `.gitignore`.
- **Trust boundaries & least privilege:** validate all inputs/payloads at API (FastAPI/Pydantic) and DB boundaries; enforce Supabase Auth, PostgreSQL RLS, and Supabase Storage policies on all user data.
- **Protected `main` branch:** never commit or push directly to `main`/`master` (blocked locally by [`.githooks/pre-commit`](.githooks/pre-commit) and [`.githooks/pre-push`](.githooks/pre-push)); never use `--no-verify`.
- **Branch/PR workflow & clean tree:** before editing, check `git status` and `.gitignore`; develop on `feat/<slug>`, `fix/<slug>`, `docs/<slug>`, or `chore/<slug>` and integrate via PR ([`.github/pull_request_template.md`](.github/pull_request_template.md)); only the orchestrating agent (never subagents) may, without asking, branch from an up-to-date `origin/main`, commit once per task after its independent review passes and it is synced to `In Review`, push its working branch without force, and open a draft PR (one per User Story; at most 4 story-less tasks per PR) and mark it ready when the batch is complete; merge stays human; never leave temporary or scratch files in the working tree.

## Scope, Hierarchy, Language & Sources of Truth

- Applies across the entire monorepo. Area `AGENTS.md` files specialize these rules without overriding them.
- **English-only standard:** all repository files (docs, `AGENTS.md`, `README.md` contracts, templates, code comments) must be in **English**.
- **Conflict rule:** if instructions or documents conflict, **stop**, do not improvise, and ask the user.
- **Precedence:** (1) Verified source code, manifests, configs, migrations -> (2) Approved docs indexed in [docs/INDEX.md](docs/INDEX.md) (`PRODUCT_BRIEF.md`, `requirements/`, `designs/`, `architecture/`, `Accepted` ADRs) -> (3) Root and area `AGENTS.md` -> (4) Unapproved drafts, temporary notes, or conversation history.

## Target Stack & Routing

- **Approved stack:** React Native / Expo / TypeScript (`apps/mobile/`), Python / FastAPI (`apps/api/`), Supabase PostgreSQL / Auth / Storage (`supabase/`), shared OpenAPI client `@elumia/api-client` (`packages/api-client/`).
- **Exclusions & scope:** components outside the initial stack require an `Accepted` ADR (Human Approvals, item 2). Canonical product scope lives in [docs/product/PRODUCT_BRIEF.md](docs/product/PRODUCT_BRIEF.md); inventing unapproved features, entities, endpoints, user stories, or architectural decisions is prohibited.

| Scope | Authoritative Reference |
| :--- | :--- |
| Mobile / Web client (`apps/mobile/`) | [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md) |
| Backend API (`apps/api/`) | [apps/api/AGENTS.md](apps/api/AGENTS.md) |
| Supabase & PostgreSQL (`supabase/`) | [supabase/AGENTS.md](supabase/AGENTS.md) |
| Shared OpenAPI client (`packages/api-client/`) | [packages/api-client/README.md](packages/api-client/README.md) |
| Roles, lifecycle & handoffs | [docs/delivery/AGENT_WORKFLOW.md](docs/delivery/AGENT_WORKFLOW.md) |
| Readiness & completion gates | [docs/delivery/DEFINITION_OF_READY.md](docs/delivery/DEFINITION_OF_READY.md), [docs/delivery/DEFINITION_OF_DONE.md](docs/delivery/DEFINITION_OF_DONE.md) |
| Documentation map | [docs/INDEX.md](docs/INDEX.md) |

## Implementation, Dependencies & Testing

- **Before editing:** read affected files, local manifests, and the target area's `AGENTS.md`; satisfy [DEFINITION_OF_READY.md](docs/delivery/DEFINITION_OF_READY.md). Keep changes strictly within task scope; never autonomously edit approved docs in `docs/product/`, `docs/requirements/`, `docs/designs/`, or `docs/architecture/`.
- Before creating a file in an area, read that area's `AGENTS.md`, even if no existing file there has been opened.
- **Minimal complete diff:** reuse existing repo helpers, components, patterns, stdlib/platform APIs, and installed deps before writing custom code; avoid single-implementation abstractions, pass-through wrappers, or unrequested config. Never cut trust-boundary validation, RLS/security, anti-data-loss error handling, accessibility, or approved requirements.
- **Systematic debugging:** reproduce and confirm root cause before patching; add a failing regression test first when a test suite exists; grep all callers and fix once in shared code. After 2 failed fix attempts, stop and report the blocker.
- **Deliberate shortcuts:** mark any intentional simplification with a known ceiling as `shortcut: <known limit>, <upgrade trigger>`.
- **Package managers (after human approval):** root JS/TS uses `pnpm` (no `package-lock.json` / `yarn.lock`); `apps/mobile/` uses `npx expo install <package>`; `apps/api/` uses `uv` (`pyproject.toml` / `uv.lock`).
- **Verification & truthfulness:** after the final edit, run every check mandated by the modified area's `AGENTS.md` (and `packages/api-client/README.md` if OpenAPI changed). Never trigger or accept automatic/interactive package downloads during checks (`npx expo-doctor`, `npx eas-cli`, unconfigured runners) — abort and ask. If a suite is unconfigured or runs zero cases, state so explicitly; never report skipped or failed checks as passed.

## Documentation & Independent Review

- Do not duplicate specs, setup guides, or area rules here: link via [docs/INDEX.md](docs/INDEX.md) and update it whenever creating, moving, or deprecating permanent docs.
- Use `docs/templates/` ([ADR](docs/templates/ADR_TEMPLATE.md), [User Story](docs/templates/USER_STORY_TEMPLATE.md), [Task](docs/templates/TASK_TEMPLATE.md)) for new artifacts and [AGENT_TOOLING.md](docs/operations/AGENT_TOOLING.md) for `docs/designs/`. Keep impacted `README.md` contracts (`Interface`, `Invariants`, `Side Effects`, `Verification`) truthful to existing code without overwriting valid human notes.
- Substantive code, schema, or design changes require an independent isolated-context review ([AGENT_TOOLING.md](docs/operations/AGENT_TOOLING.md)) verifying requirement adherence, scope, security, tests, and docs. Every finding must cite a concrete failure/risk (`file:line` + minimal fix); valid `shortcut:` comments within their stated limit are not defects.
- Verify [DEFINITION_OF_DONE.md](docs/delivery/DEFINITION_OF_DONE.md) before closing any task.
- The independent review required above is a standing user request to the primary (orchestrating) agent: launch the isolated reviewer without asking again, when the active environment supports isolated agents; otherwise stop and report it.

EGM artifact directory: .dev/docs
