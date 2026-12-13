# Documentation Index (`docs/INDEX.md`)

This index is the central documentation map for `ProjectElumia`. Every agent and collaborator must consult it to locate active governance, contracts, and specifications, and must update it whenever permanent documents are added, moved, or deprecated.

## Active Documents

| Document | Path | Responsibility | Status |
| :--- | :--- | :--- | :--- |
| Root Agent Instructions | [AGENTS.md](../AGENTS.md) | Permanent monorepo rules, English-only standard, stack boundaries, security, and human gates | Active |
| Root Blueprint (Hay) | [README.md](../README.md) | Monorepo overview, V1/V1.1/`US-0003` subsystem boundaries, global invariants, and verification commands | Active |
| Applications Blueprint (Hay) | [apps/README.md](../apps/README.md) | Intermediate EGM index of executable applications (`api`, `mobile`) | Active |
| Backend API Agent Instructions | [apps/api/AGENTS.md](../apps/api/AGENTS.md) | Area-specific rules for `uv`/Python 3.13, FastAPI `ES256` JWKS, `psycopg_pool` RLS, OpenAPI sync, and verified API gotchas | Active |
| Backend API Contract | [apps/api/README.md](../apps/api/README.md) | EGM contract for the `apps/api` workspace (`uv` manifest, OpenAPI export, RLS/JWKS & DiceBear invariants, verification) | Active |
| API `src` Layout Blueprint | [apps/api/src/README.md](../apps/api/src/README.md) | Intermediate EGM index of `apps/api/src/` | Active |
| FastAPI Package Contract | [apps/api/src/api/README.md](../apps/api/src/api/README.md) | EGM (*Peanuts*) contract of the `api` ASGI package (`/health`, `/v1/me`, `/v1/me/profile`, DiceBear `9.x` allowlist, `ES256` JWKS, `psycopg_pool` RLS) | Active |
| API Test Suite Contract | [apps/api/tests/README.md](../apps/api/tests/README.md) | EGM (*Peanuts*) contract of the `pytest` unit and local Supabase RLS/`CHECK`/backfill integration suite | Active |
| Mobile Agent Instructions | [apps/mobile/AGENTS.md](../apps/mobile/AGENTS.md) | Area-specific rules for Expo SDK 58, React Native, Expo Router, ESLint, Jest (`jest-expo`), and EAS | Active |
| Mobile Client Contract | [apps/mobile/README.md](../apps/mobile/README.md) | EGM (*Peanuts*) contract of the `mobile` workspace (Auth, Onboarding, `(app)` Precision Dock `Home` + `Profile`, `ElumiaLogo`, Space Themes `elumia.appearance.v2`, `UserAvatar`, `ThemeProvider`, `@elumia/api-client`, `jest-expo` tests) | Active |
| Shared API Client Contract | [packages/api-client/README.md](../packages/api-client/README.md) | EGM (*Peanuts*) contract of `@elumia/api-client` (`openapi.json`, `@hey-api/openapi-ts` codegen, `dist/` build prerequisite) | Active |
| Supabase Agent Instructions | [supabase/AGENTS.md](../supabase/AGENTS.md) | Area-specific rules for PostgreSQL migrations, `ENABLE`/`FORCE` RLS, `(SELECT auth.uid())`, indexing, `elumia_api` fail-closed role, and secret hygiene | Active |
| Supabase Workspace Contract | [supabase/README.md](../supabase/README.md) | EGM (*Peanuts*) contract of `supabase/` (`config.jsonc`, `app.profiles` + avatar/Space Theme migrations, `elumia_api`, local `seed.sql`) | Active |
| Documentation Index | [INDEX.md](INDEX.md) | Central map of `docs/` and repository contracts | Active |
| Product Brief | [PRODUCT_BRIEF.md](product/PRODUCT_BRIEF.md) | Canonical product vision (Personal Performance & Habits Observatory), target users, current approved scope (`V1` / `V1.1` / `US-0003` / `US-0004`), roadmap (`US-0005`/`US-0006`), and explicit exclusions | Approved |
| US-0001: Auth, Onboarding & Profile | [US-0001-auth-onboarding-profile.md](requirements/user-stories/US-0001-auth-onboarding-profile.md) | V1 user story and testable acceptance criteria (CUJs 1–6) for authentication, onboarding, and account profile | Done |
| US-0002: App Shell, DiceBear Avatar & Theme | [US-0002-app-shell-avatar-theme.md](requirements/user-stories/US-0002-app-shell-avatar-theme.md) | V1.1 user story (`#15`) and acceptance criteria for unified tab shell (`Home` + `Profile`), automatic DiceBear avatar, and synced theme/accent personalization | Done |
| US-0003: Design System & Space Theme Alignment | [US-0003-design-system-alignment-space-themes.md](requirements/user-stories/US-0003-design-system-alignment-space-themes.md) | User story (`#24`) aligning `apps/mobile/` to the Elumia Observatory Design System (10 Space Themes, `brandAmber`, 4-point SVG logo, local fonts, Core UI) and evolving the profile contract (`dark_theme`, `light_theme`) | Done |
| US-0004: Workouts Core | [US-0004-workouts-core.md](requirements/user-stories/US-0004-workouts-core.md) | User story (`pending`) for Workouts Core: hybrid strength/cardio sessions, 45-exercise global catalog + RLS-isolated custom exercises, session CRUD & duplication, backend `[pr: ★]` badges, `Workouts` tab, and `Home` Weekly Summary | Ready |
| V1 Auth, Onboarding & Profile Design | [v1-auth-onboarding-profile.md](designs/features/v1-auth-onboarding-profile.md) | Technical design for ProjectElumia V1 vertical slice (Auth, Onboarding, Account Profile, RLS, OpenAPI client) | Implemented |
| V1.1 App Shell, DiceBear Avatar & Theme Design | [v1-1-app-shell-avatar-theme.md](designs/features/v1-1-app-shell-avatar-theme.md) | Technical design for `US-0002` unified `(app)` tab shell (`Home` + `Profile`), DiceBear `9.x` PNG allowlist/fallback, and appearance persistence | Implemented (Partially Superseded by `US-0003`) |
| US-0004 Workouts Core Technical Design | [us-0004-workouts-core.md](designs/features/us-0004-workouts-core.md) | Technical design for `US-0004`: `app.exercises`/`app.workout_sessions`/`app.workout_sets` + `FORCE RLS`, FastAPI CRUD/duplication/PR★/summary endpoints, `unit_system` conversion, and Expo Router `Workouts` stack | Approved |
| Frontend Design System & Space Themes | [DESIGN_SYSTEM.md](designs/DESIGN_SYSTEM.md) | Canonical Elumia visual identity: 5 Dark (`Umbra` default) + 5 Light (`Aphelion` default) space themes, signature amber accent, 4-point star mark, typography, and component specifications | Approved |
| ADR-0001: Auth Boundary, JWKS & psycopg RLS | [ADR-0001-auth-jwks-psycopg-rls.md](architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) | Dual-plane auth boundary, async ES256 JWKS verification, Supabase SQL migrations, psycopg_pool, and NOBYPASSRLS role | Accepted |
| ADR-0002: Session Storage, Web SPA & OpenAPI Client | [ADR-0002-session-persistence-web-client-contract.md](architecture/adr/ADR-0002-session-persistence-web-client-contract.md) | Expo Web single SPA mode, platform session storage, PKCE recovery/local sign-out, and @hey-api/openapi-ts client | Accepted |
| Multi-Agent Workflow | [AGENT_WORKFLOW.md](delivery/AGENT_WORKFLOW.md) | Logical roles, delivery phases, handoffs, agent constraints, and human approval gates | Active |
| Definition of Ready | [DEFINITION_OF_READY.md](delivery/DEFINITION_OF_READY.md) | Minimum readiness criteria before starting story/task implementation | Active |
| Definition of Done | [DEFINITION_OF_DONE.md](delivery/DEFINITION_OF_DONE.md) | Mandatory completion and verification criteria prior to closure | Active |
| US-0001 Archived Tasks (`TASK-0001`–`TASK-0009`) | [archive/US-0001/](delivery/tasks/archive/US-0001/) | 9 completed V1 tasks (`#4`–`#10`, `#12`–`#13`): Supabase Auth/RLS, FastAPI JWKS & `/v1/me`, `@elumia/api-client`, Mobile Auth/Onboarding/Profile, EGM contracts, and V1 bugfixes | Done (Archived) |
| US-0002 Archived Tasks (`TASK-0010`–`TASK-0015`) | [archive/US-0002/](delivery/tasks/archive/US-0002/) | 6 completed V1.1 tasks (`#16`–`#21`): `app.profiles` avatar/theme migration, DiceBear `9.x` allowlist, OpenAPI codegen, `ThemeProvider`/`UserAvatar`, `(app)` tabs, and EGM contracts | Done (Archived) |
| US-0003 Archived Tasks (`TASK-0016`–`TASK-0021`) | [archive/US-0003/](delivery/tasks/archive/US-0003/) | 6 completed `US-0003` tasks (`#25`–`#30`): Space Theme DB/API/OpenAPI migration (`dark_theme`, `light_theme`), local fonts & `ElumiaLogo`, Precision Dock & screen restyling, and EGM contracts | Done (Archived) |
| Agent Tooling & Portability | [AGENT_TOOLING.md](operations/AGENT_TOOLING.md) | EGM plugin skills, verified Antigravity limitations, GitHub Project v2 & workspace skills overview, and harness portability | Active |
| Model Selection & Delegation Routing | [MODEL_ROUTING.md](operations/MODEL_ROUTING.md) | Decision rules (1–8), Elephant & subagent capability tiers, Antigravity model mappings, delegation log format, and empirical routing table | Active |
| Delegation Audit Hooks Proposal | [DELEGATION_HOOKS_PROPOSAL.md](operations/DELEGATION_HOOKS_PROPOSAL.md) | Inactive proposal for Antigravity `Stop` and `PreToolUse` (`invoke_subagent`) delegation audit hooks | Proposal (inactive) |
| Subagent Delegation Report Script | [scripts/agent-audit/delegation-report.mjs](../scripts/agent-audit/delegation-report.mjs) | Zero-dependency Node CLI scanning Antigravity `transcript.jsonl` files with parent-transcript join, requested-vs-observed mismatch detection, and `--flag-mismatch` reporting | Active |
| Stop Hook Report Helper Script | [scripts/agent-audit/hook-stop-report.mjs](../scripts/agent-audit/hook-stop-report.mjs) | Zero-dependency fail-open `Stop` hook helper running `delegation-report.mjs` for the current session into `.dev/logs/session-delegation-report.md` (inactive until `.agents/hooks.json` is enabled) | Inactive (proposal helper) |
| PreToolUse Subagent Audit Helper Script | [scripts/agent-audit/hook-pre-invoke-subagent.mjs](../scripts/agent-audit/hook-pre-invoke-subagent.mjs) | Zero-dependency fail-open `PreToolUse` hook helper logging `invoke_subagent` metadata in warning mode with opt-in `--enforce` guard (inactive until `.agents/hooks.json` is enabled) | Inactive (proposal helper) |
| GitHub Task Planner Skill | [.agents/skills/github-task-planner/SKILL.md](../.agents/skills/github-task-planner/SKILL.md) | Workspace skill decomposing approved stories/prompts into dual-mirrored `docs/delivery/tasks/` files, GitHub Issues, and Project v2 items | Active |
| GitHub Task Runner Skill | [.agents/skills/github-task-runner/SKILL.md](../.agents/skills/github-task-runner/SKILL.md) | Workspace skill orchestrating isolated implementation and review subagents across `Ready` tasks | Active |
| ADR Template | [ADR_TEMPLATE.md](templates/ADR_TEMPLATE.md) | Standard template for Architectural Decision Records | Active (template) |
| User Story Template | [USER_STORY_TEMPLATE.md](templates/USER_STORY_TEMPLATE.md) | Standard template for user stories anchored to `docs/product/PRODUCT_BRIEF.md` and mirrored to GitHub Issues | Active (template) |
| Task Template | [TASK_TEMPLATE.md](templates/TASK_TEMPLATE.md) | Standard template for atomic technical tasks mirrored to GitHub Issues and Project v2 | Active (template) |
| GitHub Story Issue Template | [.github/ISSUE_TEMPLATE/user_story.yml](../.github/ISSUE_TEMPLATE/user_story.yml) | GitHub Issue form mirroring `USER_STORY_TEMPLATE.md` | Active (template) |
| GitHub Task Issue Template | [.github/ISSUE_TEMPLATE/task.yml](../.github/ISSUE_TEMPLATE/task.yml) | GitHub Issue form mirroring `TASK_TEMPLATE.md` | Active (template) |

## `docs/` Directory Map

| Directory / Canonical File | Intended Purpose | Current State |
| :--- | :--- | :--- |
| `docs/product/` (`PRODUCT_BRIEF.md`) | Single canonical root document (`docs/product/PRODUCT_BRIEF.md`) for product vision, goals, and approved scope referenced by all `US-NNNN` | Contains [PRODUCT_BRIEF.md](product/PRODUCT_BRIEF.md) (`Approved`) |
| `docs/requirements/` | Approved requirements container | Contains `user-stories/` |
| `docs/requirements/user-stories/` | Approved user stories authored with [USER_STORY_TEMPLATE.md](templates/USER_STORY_TEMPLATE.md) | Contains [US-0001](requirements/user-stories/US-0001-auth-onboarding-profile.md) (`#3`, `Done`), [US-0002](requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`#15`, `Done`), [US-0003](requirements/user-stories/US-0003-design-system-alignment-space-themes.md) (`#24`, `Done`), and [US-0004](requirements/user-stories/US-0004-workouts-core.md) (`Ready`) |
| `docs/designs/` | Approved cross-cutting technical briefs and system design documents (EGM standard) | Contains [DESIGN_SYSTEM.md](designs/DESIGN_SYSTEM.md) (`Approved`) and `features/` subdirectory |
| `docs/designs/features/` | Approved feature-specific technical designs | Contains [v1-auth-onboarding-profile.md](designs/features/v1-auth-onboarding-profile.md) (`Implemented`), [v1-1-app-shell-avatar-theme.md](designs/features/v1-1-app-shell-avatar-theme.md) (`Implemented`, partially superseded by `US-0003`), and [us-0004-workouts-core.md](designs/features/us-0004-workouts-core.md) (`Approved`) |
| `docs/architecture/` | Approved architectural documentation container | Contains `adr/` |
| `docs/architecture/adr/` | Architectural Decision Records authored with [ADR_TEMPLATE.md](templates/ADR_TEMPLATE.md) | Contains [ADR-0001](architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) and [ADR-0002](architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`) |
| `docs/delivery/` | Delivery lifecycle governance (`AGENT_WORKFLOW`, `DoR`, `DoD`) | Populated |
| `docs/delivery/tasks/` | Active atomic implementation tasks authored with [TASK_TEMPLATE.md](templates/TASK_TEMPLATE.md); completed tasks are archived under `archive/US-NNNN/` | No active tasks; completed tasks archived in [`archive/US-0001/`](delivery/tasks/archive/US-0001/) (`TASK-0001`–`0009`), [`archive/US-0002/`](delivery/tasks/archive/US-0002/) (`TASK-0010`–`0015`), and [`archive/US-0003/`](delivery/tasks/archive/US-0003/) (`TASK-0016`–`0021`) |
| `docs/operations/` | Operational runbooks and agent tooling mappings | Populated ([AGENT_TOOLING.md](operations/AGENT_TOOLING.md), [MODEL_ROUTING.md](operations/MODEL_ROUTING.md), [DELEGATION_HOOKS_PROPOSAL.md](operations/DELEGATION_HOOKS_PROPOSAL.md)) |
| `docs/templates/` | Reusable Markdown templates for ADRs, user stories, and tasks | Populated |

## Maintenance Rules

1. Every new permanent document in `docs/` or `README.md` contract must be registered in the *Active Documents* table within the same change that introduces it.
2. Temporary working drafts (e.g., in `.dev/docs/` or the harness artifact directory) must not be indexed here until approved by the user.
3. Superseded documents must be explicitly marked `Deprecated` or `Superseded` with a link to their replacement, leaving no ambiguous references.
4. All permanent documents and contracts must be written in **English** per [AGENTS.md](../AGENTS.md).
