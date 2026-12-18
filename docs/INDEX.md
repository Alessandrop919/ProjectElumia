# Documentation Index (`docs/INDEX.md`)

Map of the permanent documentation of `ProjectElumia`: name, path, and one-line purpose. Statuses (story, task, ADR, design) live in each document and in the GitHub Issues, never here.

## Governance & Contracts

| Document | Path | Purpose |
| :--- | :--- | :--- |
| Root Agent Instructions | [AGENTS.md](../AGENTS.md) | Permanent monorepo rules, security, and human gates |
| Root Blueprint | [README.md](../README.md) | Monorepo overview, subsystem boundaries, global invariants, verification commands |
| Applications Blueprint | [apps/README.md](../apps/README.md) | Index of executable applications (`api`, `mobile`) |
| Backend API Agent Instructions | [apps/api/AGENTS.md](../apps/api/AGENTS.md) | Area rules for `uv`/Python, FastAPI, JWKS, RLS pool, OpenAPI sync |
| Backend API Contract | [apps/api/README.md](../apps/api/README.md) | Contract of the `apps/api` workspace |
| API `src` Layout Blueprint | [apps/api/src/README.md](../apps/api/src/README.md) | Index of `apps/api/src/` |
| FastAPI Package Contract | [apps/api/src/api/README.md](../apps/api/src/api/README.md) | Contract of the `api` ASGI package and its routes |
| API Test Suite Contract | [apps/api/tests/README.md](../apps/api/tests/README.md) | Contract of the unit and local Supabase integration tests |
| Mobile Agent Instructions | [apps/mobile/AGENTS.md](../apps/mobile/AGENTS.md) | Area rules for Expo, React Native, Expo Router, ESLint, Jest, EAS |
| Mobile Client Contract | [apps/mobile/README.md](../apps/mobile/README.md) | Contract of the `mobile` workspace |
| Shared API Client Contract | [packages/api-client/README.md](../packages/api-client/README.md) | Contract of `@elumia/api-client` (OpenAPI codegen, build) |
| Supabase Agent Instructions | [supabase/AGENTS.md](../supabase/AGENTS.md) | Area rules for migrations, RLS, roles, secret hygiene |
| Supabase Workspace Contract | [supabase/README.md](../supabase/README.md) | Contract of `supabase/` (config, migrations, seed) |

## Product, Requirements, Design & Architecture

| Document | Path | Purpose |
| :--- | :--- | :--- |
| Product Brief | [PRODUCT_BRIEF.md](product/PRODUCT_BRIEF.md) | Product vision, target users, approved scope, roadmap, exclusions |
| US-0001: Auth, Onboarding & Profile | [US-0001-auth-onboarding-profile.md](requirements/user-stories/US-0001-auth-onboarding-profile.md) | V1 story: authentication, onboarding, account profile |
| US-0002: App Shell, DiceBear Avatar & Theme | [US-0002-app-shell-avatar-theme.md](requirements/user-stories/US-0002-app-shell-avatar-theme.md) | V1.1 story: tab shell, automatic avatar, synced theme |
| US-0003: Design System & Space Theme Alignment | [US-0003-design-system-alignment-space-themes.md](requirements/user-stories/US-0003-design-system-alignment-space-themes.md) | Story: align mobile with the Observatory Design System and Space Themes |
| US-0004: Workouts Core | [US-0004-workouts-core.md](requirements/user-stories/US-0004-workouts-core.md) | Story: hybrid workout sessions, exercise catalog, summary |
| US-0005: Workout Templates | [US-0005-workout-templates.md](requirements/user-stories/US-0005-workout-templates.md) | Story: private reusable workout templates |
| US-0014: Samsung Health Export Import | [US-0014-samsung-health-export-import.md](requirements/user-stories/US-0014-samsung-health-export-import.md) | Story: health data archive, consent, workout import, External Activities |
| US-0018: Health Connect Continuous Sync | [US-0018-health-connect-sync.md](requirements/user-stories/US-0018-health-connect-sync.md) | Story: Android read-only sync of Samsung Health data via Health Connect |
| US-0019: Full Health Data Archive | [US-0019-full-health-data-archive.md](requirements/user-stories/US-0019-full-health-data-archive.md) | Story: import of every export category, chunked and resumable |
| V1 Auth, Onboarding & Profile Design | [v1-auth-onboarding-profile.md](designs/features/v1-auth-onboarding-profile.md) | Technical design of the V1 vertical slice |
| V1.1 App Shell, Avatar & Theme Design | [v1-1-app-shell-avatar-theme.md](designs/features/v1-1-app-shell-avatar-theme.md) | Technical design of the V1.1 shell, avatar, and appearance persistence |
| US-0004 Workouts Core Design | [us-0004-workouts-core.md](designs/features/us-0004-workouts-core.md) | Technical design of Workouts Core (schema, API, mobile stack) |
| US-0014 Samsung Health Import Design | [us-0014-samsung-health-export-import.md](designs/features/us-0014-samsung-health-export-import.md) | Technical design of the health data archive, export import, and External Activities |
| US-0019 Full Health Data Archive Design | [us-0019-full-health-data-archive.md](designs/features/us-0019-full-health-data-archive.md) | Design addendum: storage measurement, category and record rules, chunked upload |
| Frontend Design System & Space Themes | [DESIGN_SYSTEM.md](designs/DESIGN_SYSTEM.md) | Visual identity, space themes, typography, component specs |
| ADR-0001: Auth Boundary, JWKS & psycopg RLS | [ADR-0001-auth-jwks-psycopg-rls.md](architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) | Auth boundary, JWKS verification, RLS role |
| ADR-0002: Session Storage, Web SPA & OpenAPI Client | [ADR-0002-session-persistence-web-client-contract.md](architecture/adr/ADR-0002-session-persistence-web-client-contract.md) | Web SPA mode, session storage, generated client |
| ADR-0003: Health Data Archive, Source Rules, Consent & Upload | [ADR-0003-health-data-archive-source-rules-consent-upload.md](architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md) | Per-user JSONB archive, source and overlap rules, consent, client-driven upload |

## Delivery & Tasks

| Document | Path | Purpose |
| :--- | :--- | :--- |
| Multi-Agent Workflow | [AGENT_WORKFLOW.md](delivery/AGENT_WORKFLOW.md) | Roles, phases, handoffs, approval gates |
| Definition of Ready | [DEFINITION_OF_READY.md](delivery/DEFINITION_OF_READY.md) | Criteria before starting a story or task |
| Definition of Done | [DEFINITION_OF_DONE.md](delivery/DEFINITION_OF_DONE.md) | Criteria before closing a story or task |
| Independent Review Rubric | [REVIEW_RUBRIC.md](delivery/REVIEW_RUBRIC.md) | Fixed audit order, finding format, and grouping for isolated reviewers |
| Active Tasks | [delivery/tasks/](delivery/tasks/) | One file per atomic task (`TASK-NNNN-*.md`); not listed individually here |
| Archived Tasks | [delivery/tasks/archive/](delivery/tasks/archive/) | Completed tasks, grouped by story (`US-NNNN/`) |

## Operations & Tooling

| Document | Path | Purpose |
| :--- | :--- | :--- |
| Agent Tooling & Portability | [AGENT_TOOLING.md](operations/AGENT_TOOLING.md) | EGM review, subagent rules, GitHub Project, harness portability |
| Model Selection & Delegation Routing | [MODEL_ROUTING.md](operations/MODEL_ROUTING.md) | Harness-neutral routing rules and tiers |
| Antigravity Model Mapping | [harness/antigravity.md](operations/harness/antigravity.md) | Antigravity models per tier, delegation log, inactive audit hooks proposal |
| Claude Code Model Mapping | [harness/claude-code.md](operations/harness/claude-code.md) | Claude models per tier, project agents, task size and context budget |
| Delegation Report Script | [delegation-report.mjs](../scripts/agent-audit/delegation-report.mjs) | Reports subagent delegations from Antigravity and Claude Code transcripts (metadata only) |
| Stop Hook Report Helper | [hook-stop-report.mjs](../scripts/agent-audit/hook-stop-report.mjs) | Inactive `Stop` hook helper (proposal) |
| PreToolUse Audit Helper | [hook-pre-invoke-subagent.mjs](../scripts/agent-audit/hook-pre-invoke-subagent.mjs) | Inactive `PreToolUse` subagent audit helper (proposal) |
| Reviewer Read-only Git Hook | [hook-reviewer-readonly-bash.mjs](../scripts/agent-audit/hook-reviewer-readonly-bash.mjs) | Active `PreToolUse` guard limiting `independent-reviewer` Bash to read-only Git |
| SubagentStop Delegation Log Hook | [hook-subagent-stop-log.mjs](../scripts/agent-audit/hook-subagent-stop-log.mjs) | Active `SubagentStop` hook upserting one metadata row per subagent into the Git-ignored `.dev/logs/delegations.md` |
| GitHub Task Planner Skill | [SKILL.md](../.agents/skills/github-task-planner/SKILL.md) | Decomposes approved stories into tasks, Issues, and Project items |
| GitHub Task Runner Skill | [SKILL.md](../.agents/skills/github-task-runner/SKILL.md) | Runs `Ready` tasks with isolated implementation and review subagents |
| Claude Code Adapter Layer | [.claude/skills/](../.claude/skills/) · [.claude/rules/](../.claude/rules/) · [.claude/agents/](../.claude/agents/) | Skill wrappers, per-area rule pointers, implementer/reviewer agents |
| ADR Template | [ADR_TEMPLATE.md](templates/ADR_TEMPLATE.md) | Template for ADRs |
| User Story Template | [USER_STORY_TEMPLATE.md](templates/USER_STORY_TEMPLATE.md) | Template for user stories |
| Task Template | [TASK_TEMPLATE.md](templates/TASK_TEMPLATE.md) | Template for atomic tasks |
| Pull Request Template | [pull_request_template.md](../.github/pull_request_template.md) | Checklist for every pull request |
| Git Hooks | [.githooks/](../.githooks/) | `pre-commit` and `pre-push` hooks protecting `main` |
| Claude Code Settings | [settings.json](../.claude/settings.json) | Project permission rules (`deny`/`ask`) for Claude Code |
| GitHub Story Issue Template | [user_story.yml](../.github/ISSUE_TEMPLATE/user_story.yml) | Issue form mirroring the story template |
| GitHub Task Issue Template | [task.yml](../.github/ISSUE_TEMPLATE/task.yml) | Issue form mirroring the task template |

## Maintenance Rules

1. Register every new permanent document in `docs/` or `README.md` contract here in the same change; tasks are excluded.
2. Temporary drafts (e.g., in `.dev/docs/` or the harness artifact directory) must not be indexed until approved by the user.
3. Mark a superseded document `Deprecated` or `Superseded` in its own file, with a link to its replacement, and update or remove its row here.
4. All permanent documents and contracts must be written in **English** per [AGENTS.md](../AGENTS.md).
5. Listing in this index does not imply approval; check the `Status` field in the document itself (precedence per [AGENTS.md](../AGENTS.md)).
