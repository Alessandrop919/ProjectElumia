# ProjectElumia — Permanent Agent Instructions

This document defines the permanent operational rules for the `ProjectElumia` repository. It is neutral with respect to AI providers, models, and execution harnesses. Environment-specific agent tooling details are isolated in [docs/operations/AGENT_TOOLING.md](docs/operations/AGENT_TOOLING.md).

## Scope, Hierarchy, and Language Standard

- These rules apply across the entire monorepo.
- Area-specific `AGENTS.md` files (currently [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md), [apps/api/AGENTS.md](apps/api/AGENTS.md), and [supabase/AGENTS.md](supabase/AGENTS.md)) specialize these instructions for their directory without overriding repository-wide rules.
- **Repository language standard:** all files in the repository — including all `AGENTS.md` files, EGM `README.md` contracts, governance and delivery documents, product/requirements/design/architecture documents, templates, and code comments — must be written in **English**.
- If you detect any conflict between instructions or documents, **stop**, do not improvise, and ask the user for resolution before editing files.

## Sources of Truth

When discrepancies arise, follow this strict order of precedence:

1. **Verified source code, manifests, configurations, and migrations** in the repository.
2. **Approved documentation** indexed in [docs/INDEX.md](docs/INDEX.md) (specifications in `docs/product/PRODUCT_BRIEF.md`, `docs/requirements/`, `docs/designs/`, `docs/architecture/`, and ADRs in `Accepted` status).
3. **Operational instructions** in this file and area-specific `AGENTS.md` files.
4. **Unapproved drafts, temporary notes, or conversation history**.

## Target Stack and Initial Boundaries

- **Mobile/web client:** React Native, Expo, TypeScript (`apps/mobile/`).
- **Backend API:** Python, FastAPI (`apps/api/`).
- **Data, authentication, and storage:** Supabase — PostgreSQL, Supabase Auth, Supabase Storage (`supabase/`).
- **Shared packages:** `packages/api-client/` (pre-configured workspace directory, currently empty).
- **Excluded from initial scope:** Redis, dedicated asynchronous workers, and microservices. Do not introduce or design for them unless explicitly approved through an `Accepted` ADR.
- **Current product status:** the product has not been defined yet. Inventing unapproved features, domain entities, API endpoints, user stories, or architectural decisions is strictly prohibited.

## Agent Roles

Multi-agent collaboration is organized around logical roles independent of the underlying AI infrastructure (defined in [docs/delivery/AGENT_WORKFLOW.md](docs/delivery/AGENT_WORKFLOW.md)):

- **Product / Requirements Analysis:** structures user-approved requirements (anchored to `docs/product/PRODUCT_BRIEF.md`) into user stories without inventing scope.
- **Architecture & Design:** authors technical designs and ADRs in `Proposed` status prior to implementation.
- **Area Implementation:** applies targeted changes within `apps/mobile`, `apps/api`, `supabase`, or `packages/api-client`.
- **Independent Review:** audits documents, plans, and diffs in an isolated context before closure.
- **Verification & QA:** executes and truthfully reports tests, linters, typechecks, and security checks.
- **Coordination:** decomposes work and manages handoffs across agents.

## Implementation Rules

- Read all affected files, local manifests, and any area-specific `AGENTS.md` before proposing or applying changes.
- Satisfy [docs/delivery/DEFINITION_OF_READY.md](docs/delivery/DEFINITION_OF_READY.md) before starting any implementation work.
- Keep every change strictly within the assigned task scope; avoid unrequested opportunistic refactoring.
- **Minimal complete diff:** reuse existing repository helpers, components, patterns, standard library/platform APIs, and already-installed dependencies before writing custom code. Avoid single-implementation abstractions, pass-through wrappers, or unrequested options/config. Never cut trust-boundary validation, RLS/security, anti-data-loss error handling, accessibility, or approved requirements.
- **Bug fixes & systematic debugging:** reproduce the issue and confirm the root cause before patching; when a test suite exists, write a failing regression test first; grep all callers of the affected function or contract and fix the root cause once in shared code rather than patching a single caller. If 2 fix attempts fail, stop, reassess hypotheses, and report the blocker instead of shotgun-patching.
- **Deliberate shortcuts:** mark any intentional simplification with a known ceiling using an inline comment `shortcut: <known limit>, <upgrade trigger>` so technical debt stays auditable via `git grep`.
- Implementation agents must not autonomously modify approved documents in `docs/product/`, `docs/requirements/`, `docs/designs/`, or `docs/architecture/`: flag any required change and wait for human approval.
- Do not duplicate configuration or application logic that already exists in the repository.
- Inside `apps/mobile/`, follow [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md) in full:
  - use Expo Router in `src/app/` while keeping components, hooks, and utilities outside `src/app/`;
  - never manually create or edit `ios/` or `android/` (Continuous Native Generation via `app.json` and config plugins);
  - always check the Expo SDK major version in [apps/mobile/package.json](apps/mobile/package.json) and consult the matching versioned Expo documentation before using Expo or React Native APIs.

## Documentation Rules

- Do not duplicate architectural details, setup guides, or domain specifications in this file: link to dedicated documents through [docs/INDEX.md](docs/INDEX.md).
- Treat `docs/product/PRODUCT_BRIEF.md` as the single canonical root document for product vision and approved product scope, referenced by all user stories (`US-NNNN`).
- Use exclusively the templates in `docs/templates/` for new ADRs ([ADR_TEMPLATE.md](docs/templates/ADR_TEMPLATE.md)), user stories ([USER_STORY_TEMPLATE.md](docs/templates/USER_STORY_TEMPLATE.md)), and tasks ([TASK_TEMPLATE.md](docs/templates/TASK_TEMPLATE.md)); for documents in `docs/designs/`, follow the workflow and standards documented in [docs/operations/AGENT_TOOLING.md](docs/operations/AGENT_TOOLING.md).
- Update [docs/INDEX.md](docs/INDEX.md) whenever you create, move, or deprecate a permanent document.
- Treat root, area, and package `README.md` files as verified contracts reflecting actual existing code (`Interface`, `Invariants`, `Side Effects`, `Verification`): never describe future components or temporary starter demo code as permanently implemented, and update them whenever you change public interfaces, invariants, or module boundaries without overwriting valid human notes unnecessarily.

## Task Management

- Every feature unit of work must derive from an approved requirement anchored in `docs/product/PRODUCT_BRIEF.md` and be tracked through User Stories and Tasks conforming to their templates.
- Follow the phases, handoffs, and blocking criteria defined in [docs/delivery/AGENT_WORKFLOW.md](docs/delivery/AGENT_WORKFLOW.md).
- Before declaring work complete, verify every item in [docs/delivery/DEFINITION_OF_DONE.md](docs/delivery/DEFINITION_OF_DONE.md).

## Dependency Management

- **Root JS/TS monorepo:** use `pnpm` (enforced in [package.json](package.json) and [pnpm-workspace.yaml](pnpm-workspace.yaml)); never introduce `package-lock.json` or `yarn.lock`.
- **Mandatory exception for `apps/mobile/` (consistent with [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md)):** install Expo SDK-compatible packages via `npx expo install <package>` instead of bare `pnpm add`, `npm install`, or `yarn add`.
- **Backend `apps/api/`:** manage Python dependencies exclusively with `uv` via [apps/api/pyproject.toml](apps/api/pyproject.toml) and `apps/api/uv.lock`.
- Never add or upgrade libraries, plugins, or external services without documented technical justification and explicit human approval.

## Security Rules

- **Secrets and environment variables:** creating, reading to expose, printing in logs, or committing `.env` or `.env.*` files (except `.env.example`), API keys, tokens, passwords, or contents of `supabase/.temp/` is strictly prohibited.
- **Trust boundaries:** always validate inputs and payloads at API boundaries (FastAPI / Pydantic) and database boundaries; never expose Supabase service-role keys in client applications.
- **Authorization and data:** every table, storage bucket, or API endpoint accessing user data must enforce least privilege (Supabase Auth + PostgreSQL Row Level Security + Supabase Storage policies).
- Never bypass security controls, access policies, or `.gitignore` rules.

## Git Rules

- Before editing any files, check `git status` and verify that [`.gitignore`](.gitignore) (and area `.gitignore` files) cover any generated or sensitive artifacts.
- **Protected `main` branch:** `main` is a protected integration branch. Direct commits and direct pushes to `main` (or `master`) are prohibited and blocked locally by [`.githooks/pre-commit`](.githooks/pre-commit) and [`.githooks/pre-push`](.githooks/pre-push) (`git config core.hooksPath .githooks`). Never bypass Git hooks with `--no-verify`.
- **Branch and Pull Request workflow:** all changes must be developed on a dedicated working branch (`feat/<slug>`, `fix/<slug>`, `docs/<slug>`, or `chore/<slug>`) branched from `main` and integrated into `main` via Pull Request using [`.github/pull_request_template.md`](.github/pull_request_template.md) after verification and independent review.
- **Absolute prohibitions without explicit user instruction:** never run `git commit`, `git push`, `git rebase`, `git reset --hard`, destructive `git checkout`/`switch`, branch creation, PR creation/merge, or any other Git history mutation.
- Never leave temporary or scratch files in the repository working tree.

## Testing

- Always execute the checks relevant to the modified area before closing a task:
  - `apps/mobile/`: `npx tsc --noEmit` and `npx expo lint` (as required by [apps/mobile/AGENTS.md](apps/mobile/AGENTS.md)).
  - `apps/api/`: `uv run pytest` and `uv run ruff check` inside `apps/api/`.
  - `supabase/`: verify local SQL linting/migrations whenever SQL schemas or migrations are present.
- **Ban on automatic installations during checks:** never run or accept interactive or automatic dependency downloads/installations during lint, test, or diagnostic commands (e.g., `npx expo-doctor`, `npx eas-cli`, or an unconfigured test runner); abort the command and request human approval.
- **Absolute truthfulness:** if a test suite or linter is not yet configured for an area (e.g., unit tests in `apps/mobile/` or `supabase/tests/`) or executes zero cases, state that explicitly in your report; never report a skipped, unexecuted, or failed check as passed.

## Code Review

- Every substantive change to code, data schemas, or design documents requires an independent review before being considered done.
- The review must verify: requirement adherence, absence of out-of-scope code or dependencies, security compliance, test coverage, and documentation consistency.
- Every finding must cite a concrete failure or risk case (`file:line` + minimal fix) rather than style preferences or vague suggestions; a valid `shortcut:` comment whose stated limit is not exceeded by current requirements is treated as a deliberate decision rather than a defect.
- Operational procedures for running isolated-context reviews are documented in [docs/operations/AGENT_TOOLING.md](docs/operations/AGENT_TOOLING.md).

## Human Approvals

You must stop and wait for explicit user confirmation before:

1. Defining or modifying product goals (`docs/product/PRODUCT_BRIEF.md`), requirements, user stories, or scope.
2. Marking an ADR as `Accepted` or introducing components outside the initial stack (e.g., Redis, dedicated workers, microservices).
3. Adding or upgrading production dependencies, dev dependencies, or infrastructure tooling.
4. Modifying PostgreSQL schemas, RLS policies, Supabase Auth/Storage configurations, or security rules.
5. Running `git commit`, `git push`, branching operations, or destructive repository commands.
