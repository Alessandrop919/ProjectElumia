# Documentation Index (`docs/INDEX.md`)

This index is the central documentation map for `ProjectElumia`. Every agent and collaborator must consult it to locate active governance, contracts, and specifications, and must update it whenever permanent documents are added, moved, or deprecated.

## Active Documents

| Document | Path | Responsibility | Status |
| :--- | :--- | :--- | :--- |
| Root Agent Instructions | [AGENTS.md](../AGENTS.md) | Permanent monorepo rules, English-only standard, stack boundaries, security, and human gates | Active |
| Root Blueprint (Hay) | [README.md](../README.md) | Monorepo overview, V1/V1.1 foundation subsystem boundaries, global invariants, and verification commands | Active |
| Applications Blueprint (Hay) | [apps/README.md](../apps/README.md) | Intermediate EGM index of executable applications (`api`, `mobile`) | Active |
| Backend API Contract | [apps/api/README.md](../apps/api/README.md) | EGM contract for the `apps/api` workspace (`uv` manifest, OpenAPI export, RLS/JWKS & DiceBear invariants, verification) | Active |
| API `src` Layout Blueprint | [apps/api/src/README.md](../apps/api/src/README.md) | Intermediate EGM index of `apps/api/src/` | Active |
| FastAPI Package Contract | [apps/api/src/api/README.md](../apps/api/src/api/README.md) | EGM (*Peanuts*) contract of the `api` ASGI package (`/health`, `/v1/me`, `/v1/me/profile`, DiceBear `9.x` allowlist, `ES256` JWKS, `psycopg_pool` RLS) | Active |
| API Test Suite Contract | [apps/api/tests/README.md](../apps/api/tests/README.md) | EGM (*Peanuts*) contract of the `pytest` unit and local Supabase RLS/`CHECK`/backfill integration suite | Active |
| Mobile Agent Instructions | [apps/mobile/AGENTS.md](../apps/mobile/AGENTS.md) | Area-specific rules for Expo SDK 58, React Native, Expo Router, ESLint, Jest (`jest-expo`), and EAS | Active |
| Mobile Client Contract | [apps/mobile/README.md](../apps/mobile/README.md) | EGM (*Peanuts*) contract of the `mobile` workspace (V1/V1.1 Auth, Onboarding, `(app)` `Tabs` `Home` + `Profile`, `UserAvatar`, `ThemeProvider`, `@elumia/api-client`, `jest-expo` tests) | Active |
| Shared API Client Contract | [packages/api-client/README.md](../packages/api-client/README.md) | EGM (*Peanuts*) contract of `@elumia/api-client` (`openapi.json`, `@hey-api/openapi-ts` codegen, `dist/` build prerequisite) | Active |
| Supabase Workspace Contract | [supabase/README.md](../supabase/README.md) | EGM (*Peanuts*) contract of `supabase/` (`config.jsonc`, `app.profiles` + V1.1 avatar/theme migration, `elumia_api`, local `seed.sql`) | Active |
| Documentation Index | [INDEX.md](INDEX.md) | Central map of `docs/` and repository contracts | Active |
| Product Brief | [PRODUCT_BRIEF.md](product/PRODUCT_BRIEF.md) | Canonical product vision, target users, approved V1 scope, and explicit exclusions | Approved |
| US-0001: Auth, Onboarding & Profile | [US-0001-auth-onboarding-profile.md](requirements/user-stories/US-0001-auth-onboarding-profile.md) | V1 user story and testable acceptance criteria (CUJs 1–6) for authentication, onboarding, and account profile | Done |
| US-0002: App Shell, DiceBear Avatar & Theme | [US-0002-app-shell-avatar-theme.md](requirements/user-stories/US-0002-app-shell-avatar-theme.md) | V1.1 user story (`#15`) and acceptance criteria for unified tab shell (`Home` + `Profile`), automatic DiceBear avatar, and synced theme/accent personalization | Ready |
| V1 Auth, Onboarding & Profile Design | [v1-auth-onboarding-profile.md](designs/features/v1-auth-onboarding-profile.md) | Technical design for ProjectElumia V1 vertical slice (Auth, Onboarding, Account Profile, RLS, OpenAPI client) | Approved |
| V1.1 App Shell, DiceBear Avatar & Theme Design | [v1-1-app-shell-avatar-theme.md](designs/features/v1-1-app-shell-avatar-theme.md) | Technical design for `US-0002` unified `(app)` tab shell (`Home` + `Profile`), DiceBear `9.x` PNG allowlist/fallback, and synced WCAG AA theme/accent personalization | Approved |
| Frontend Design System & Space Themes | [DESIGN_SYSTEM.md](designs/DESIGN_SYSTEM.md) | Canonical Elumia visual identity: 5 Dark (`Umbra` default) + 5 Light (`Aphelion` default) space themes, signature amber accent, 4-point star mark, typography, and component specifications | Approved |
| ADR-0001: Auth Boundary, JWKS & psycopg RLS | [ADR-0001-auth-jwks-psycopg-rls.md](architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) | Dual-plane auth boundary, async ES256 JWKS verification, Supabase SQL migrations, psycopg_pool, and NOBYPASSRLS role | Accepted |
| ADR-0002: Session Storage, Web SPA & OpenAPI Client | [ADR-0002-session-persistence-web-client-contract.md](architecture/adr/ADR-0002-session-persistence-web-client-contract.md) | Expo Web single SPA mode, platform session storage, PKCE recovery/local sign-out, and @hey-api/openapi-ts client | Accepted |
| Multi-Agent Workflow | [AGENT_WORKFLOW.md](delivery/AGENT_WORKFLOW.md) | Logical roles, delivery phases, handoffs, agent constraints, and human approval gates | Active |
| Definition of Ready | [DEFINITION_OF_READY.md](delivery/DEFINITION_OF_READY.md) | Minimum readiness criteria before starting story/task implementation | Active |
| Definition of Done | [DEFINITION_OF_DONE.md](delivery/DEFINITION_OF_DONE.md) | Mandatory completion and verification criteria prior to closure | Active |
| TASK-0001 (`#4`): Supabase Auth, `app.profiles` & RLS | [TASK-0001-supabase-auth-profiles-rls.md](delivery/tasks/TASK-0001-supabase-auth-profiles-rls.md) | Wave 1 task (`area:supabase`): Auth hardening, `app.profiles` schema, `elumia_api` role, RLS policies, and local seed | In Review |
| TASK-0002 (`#5`): FastAPI Settings, JWKS & DB RLS | [TASK-0002-api-settings-jwks-db-rls.md](delivery/tasks/TASK-0002-api-settings-jwks-db-rls.md) | Wave 2a task (`area:api`): FastAPI settings, async `ES256` JWKS verifier, and `psycopg_pool` RLS transaction dependency | In Review |
| TASK-0003 (`#6`): FastAPI `/v1/me`, OpenAPI & RLS Tests | [TASK-0003-api-me-endpoints-openapi-tests.md](delivery/tasks/TASK-0003-api-me-endpoints-openapi-tests.md) | Wave 2b task (`area:api`): `GET /v1/me` & `PUT /v1/me/profile`, lifespan/CORS/errors, OpenAPI export, and RLS integration tests | In Review |
| TASK-0004 (`#7`): `@elumia/api-client` Codegen & Build | [TASK-0004-api-client-openapi-codegen-build.md](delivery/tasks/TASK-0004-api-client-openapi-codegen-build.md) | Wave 3 task (`area:api-client`): OpenAPI 3.1 export, `@hey-api/openapi-ts` codegen, and `tsc` `dist/` build | In Review |
| TASK-0005 (`#8`): Mobile Reset, Infra & `AuthProvider` | [TASK-0005-mobile-reset-infra-auth-provider.md](delivery/tasks/TASK-0005-mobile-reset-infra-auth-provider.md) | Wave 4a task (`area:mobile`): Starter removal, Expo/Jest config, Supabase/API wiring, and `AuthProvider` state machine | In Review |
| TASK-0006 (`#9`): Mobile Auth, Onboarding & Profile UI | [TASK-0006-mobile-auth-onboarding-profile-ui.md](delivery/tasks/TASK-0006-mobile-auth-onboarding-profile-ui.md) | Wave 4b task (`area:mobile`): Expo Router route guard, `(auth)` / `(onboarding)` / `(app)` screens, and RNTL component tests | In Review |
| TASK-0007 (`#10`): EGM `README.md` Contracts & Docs Sync | [TASK-0007-egm-readme-contracts-docs-sync.md](delivery/tasks/TASK-0007-egm-readme-contracts-docs-sync.md) | Wave 5 task (`area:docs`): EGM `README.md` contracts (`supabase`, `api-client`, `api`, `mobile`, root), test note, and `docs/INDEX.md` | In Review |
| TASK-0008 (`#12`): API JWKS Optional `nbf` Claim Fix | [TASK-0008-api-jwks-optional-nbf-supabase-jwt.md](delivery/tasks/TASK-0008-api-jwks-optional-nbf-supabase-jwt.md) | Bugfix task (`area:api`): Stop requiring optional `nbf` in `JWKSClient.verify_token` for real Supabase ES256 JWTs while keeping `verify_nbf: True` | Ready |
| TASK-0009 (`#13`): Mobile `/callback` Hang & Auth Feedback | [TASK-0009-mobile-auth-callback-hang-and-feedback.md](delivery/tasks/TASK-0009-mobile-auth-callback-hang-and-feedback.md) | Bugfix task (`area:mobile`): Fix infinite `/callback` spinner, silent post-login `401`/unverified-email errors, and consistent auth success/failure feedback | Ready |
| TASK-0010 (`#16`): Supabase `app.profiles` Avatar & Theme Migration | [TASK-0010-supabase-profiles-avatar-theme-migration.md](delivery/tasks/TASK-0010-supabase-profiles-avatar-theme-migration.md) | V1.1 Wave 1 task (`area:supabase`): Additive `app.profiles` `avatar_url`, `theme_mode`, `accent_color` columns, SHA-256 backfill, and `CHECK` constraints | In Review |
| TASK-0011 (`#17`): FastAPI DiceBear Allowlist, Appearance & RLS Tests | [TASK-0011-api-dicebear-avatar-theme-endpoints-tests.md](delivery/tasks/TASK-0011-api-dicebear-avatar-theme-endpoints-tests.md) | V1.1 Wave 2 task (`area:api`): DiceBear `9.x` PNG allowlist/reconstructor, `/v1/me` & `PUT /v1/me/profile` appearance fields, and pytest unit + RLS suite | In Review |
| TASK-0012 (`#18`): `@elumia/api-client` V1.1 OpenAPI Codegen & Build | [TASK-0012-api-client-v1-1-openapi-codegen-build.md](delivery/tasks/TASK-0012-api-client-v1-1-openapi-codegen-build.md) | V1.1 Wave 3 task (`area:api-client`): Export updated OpenAPI 3.1 contract, regenerate `@elumia/api-client`, and build `dist/` | In Review |
| TASK-0013 (`#19`): Mobile `ThemeProvider`, Cache, `UserAvatar` & Theming | [TASK-0013-mobile-theme-provider-avatar-global-theming.md](delivery/tasks/TASK-0013-mobile-theme-provider-avatar-global-theming.md) | V1.1 Wave 4a task (`area:mobile`): WCAG AA tokens, synchronous `elumia.appearance.v1` cache, `ThemeProvider`, `UserAvatar` fallback, and global theming | In Review |
| TASK-0014 (`#20`): Mobile `(app)` Tabs, `Home` & `Profile` Personalization | [TASK-0014-mobile-app-tabs-home-profile-personalization.md](delivery/tasks/TASK-0014-mobile-app-tabs-home-profile-personalization.md) | V1.1 Wave 4b task (`area:mobile`): Unified `(app)` `Tabs` (`Home` + `Profile`), `Home` screen, Avatar Studio + Appearance controls, and RNTL tests | In Review |
| TASK-0015 (`#21`): V1.1 EGM `README.md` Contracts & Docs Sync | [TASK-0015-egm-readme-contracts-docs-sync-v1-1.md](delivery/tasks/TASK-0015-egm-readme-contracts-docs-sync-v1-1.md) | V1.1 Wave 5 task (`area:docs`): Update EGM `README.md` contracts across touched workspaces and synchronize `docs/INDEX.md` | In Review |
| Agent Tooling & Portability | [AGENT_TOOLING.md](operations/AGENT_TOOLING.md) | EGM plugin skills, GitHub Project v2 & Issue sync, workspace task skills, Goldfish reviewers, and portability | Active |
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
| `docs/requirements/user-stories/` | Approved user stories authored with [USER_STORY_TEMPLATE.md](templates/USER_STORY_TEMPLATE.md) | Contains [US-0001](requirements/user-stories/US-0001-auth-onboarding-profile.md) (`#3`, `Done`) and [US-0002](requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`#15`, `Ready`) |
| `docs/designs/` | Approved cross-cutting technical briefs and system design documents (EGM standard) | Contains [DESIGN_SYSTEM.md](designs/DESIGN_SYSTEM.md) (`Approved`) and `features/` subdirectory |
| `docs/designs/features/` | Approved feature-specific technical designs | Contains [v1-auth-onboarding-profile.md](designs/features/v1-auth-onboarding-profile.md) (`Approved`) and [v1-1-app-shell-avatar-theme.md](designs/features/v1-1-app-shell-avatar-theme.md) (`Approved`) |
| `docs/architecture/` | Approved architectural documentation container | Contains `adr/` |
| `docs/architecture/adr/` | Architectural Decision Records authored with [ADR_TEMPLATE.md](templates/ADR_TEMPLATE.md) | Contains [ADR-0001](architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) and [ADR-0002](architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`) |
| `docs/delivery/` | Delivery lifecycle governance (`AGENT_WORKFLOW`, `DoR`, `DoD`) | Populated |
| `docs/delivery/tasks/` | Atomic implementation tasks authored with [TASK_TEMPLATE.md](templates/TASK_TEMPLATE.md) | Contains `TASK-0001` (`#4`) through `TASK-0009` (`#13`) (`US-0001`), plus `TASK-0010` (`#16`) through `TASK-0015` (`#21`) (`US-0002`, `In Review`) |
| `docs/operations/` | Operational runbooks and agent tooling mappings | Populated ([AGENT_TOOLING.md](operations/AGENT_TOOLING.md)) |
| `docs/templates/` | Reusable Markdown templates for ADRs, user stories, and tasks | Populated |

## Maintenance Rules

1. Every new permanent document in `docs/` or `README.md` contract must be registered in the *Active Documents* table within the same change that introduces it.
2. Temporary working drafts (e.g., in `.dev/docs/` or the harness artifact directory) must not be indexed here until approved by the user.
3. Superseded documents must be explicitly marked `Deprecated` or `Superseded` with a link to their replacement, leaving no ambiguous references.
4. All permanent documents and contracts must be written in **English** per [AGENTS.md](../AGENTS.md).
