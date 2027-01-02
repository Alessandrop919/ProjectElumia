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
| Self-Hosted Deployment Contract | [deploy/selfhost/README.md](../deploy/selfhost/README.md) | Contract of the 4-container Docker Compose stack and its root release, status, backup and restore commands |

## Product, Requirements, Design & Architecture

| Document | Path | Purpose |
| :--- | :--- | :--- |
| Product Brief | [PRODUCT_BRIEF.md](product/PRODUCT_BRIEF.md) | Product vision, target users, approved scope, roadmap, exclusions |
| US-0001: Auth, Onboarding & Profile | [US-0001-auth-onboarding-profile.md](requirements/user-stories/US-0001-auth-onboarding-profile.md) | V1 story: authentication, onboarding, account profile |
| US-0002: App Shell, DiceBear Avatar & Theme | [US-0002-app-shell-avatar-theme.md](requirements/user-stories/US-0002-app-shell-avatar-theme.md) | V1.1 story: tab shell, automatic avatar, synced theme |
| US-0003: Design System & Space Theme Alignment | [US-0003-design-system-alignment-space-themes.md](requirements/user-stories/US-0003-design-system-alignment-space-themes.md) | Story: align mobile with the Observatory Design System and Space Themes |
| US-0004: Workouts Core | [US-0004-workouts-core.md](requirements/user-stories/US-0004-workouts-core.md) | Story: hybrid workout sessions, exercise catalog, summary |
| US-0005: Workout Templates | [US-0005-workout-templates.md](requirements/user-stories/US-0005-workout-templates.md) | Story: private reusable workout templates |
| US-0007: Live Workout Session | [US-0007-live-workout-session.md](requirements/user-stories/US-0007-live-workout-session.md) | Story: live workout with set check-off, measured duration, rest timer, and active workout pill |
| US-0008: Exercise Trend | [US-0008-exercise-trend.md](requirements/user-stories/US-0008-exercise-trend.md) | Story: best set of one exercise across its latest sessions, on Exercise Insights and `Home` |
| US-0014: Samsung Health Export Import | [US-0014-samsung-health-export-import.md](requirements/user-stories/US-0014-samsung-health-export-import.md) | Story: health data archive, consent, workout import, External Activities |
| US-0018: Health Connect Continuous Sync | [US-0018-health-connect-sync.md](requirements/user-stories/US-0018-health-connect-sync.md) | Story: Android read-only sync of Samsung Health data via Health Connect |
| US-0019: Full Health Data Archive | [US-0019-full-health-data-archive.md](requirements/user-stories/US-0019-full-health-data-archive.md) | Story: import of every export category, chunked and resumable |
| US-0020: Nutrition Core & Saved Meals | [US-0020-nutrition-core.md](requirements/user-stories/US-0020-nutrition-core.md) | Story: daily calorie/macro diary, Open Food Facts proxy & snapshots, custom foods, barcode, Saved Meals |
| US-0024: Exercise Insights | [US-0024-exercise-insights.md](requirements/user-stories/US-0024-exercise-insights.md) | Done story: per-exercise history, PR timeline, estimated one-rep max |
| US-0025: Weekly Muscle Group Balance | [US-0025-weekly-muscle-group-balance.md](requirements/user-stories/US-0025-weekly-muscle-group-balance.md) | Draft story: weekly strength sets per muscle group on Home |
| US-0026: Monthly Training Report | [US-0026-monthly-training-report.md](requirements/user-stories/US-0026-monthly-training-report.md) | Draft story: on-request monthly report with previous-month comparison |
| US-0027: Workout History Filters & Search | [US-0027-workout-history-filters-search.md](requirements/user-stories/US-0027-workout-history-filters-search.md) | Draft story: server-side history filters and title search |
| US-0028: Weekly Observatory Briefing | [US-0028-weekly-observatory-briefing.md](requirements/user-stories/US-0028-weekly-observatory-briefing.md) | Done story: cross-domain weekly Alignment Score across workouts, nutrition, and watch recovery |
| US-0029: First Light Foundations | [US-0029-first-light-foundations.md](requirements/user-stories/US-0029-first-light-foundations.md) | Story: tokens, primitives, drawings, and shell of the First Light redesign |
| US-0030: First Light Home | [US-0030-first-light-home.md](requirements/user-stories/US-0030-first-light-home.md) | Story: `Home` rebuilt with First Light: day, next workout, week, and meals |
| US-0031: First Light Weekly Briefing | [US-0031-first-light-weekly-briefing.md](requirements/user-stories/US-0031-first-light-weekly-briefing.md) | Story: Weekly Briefing rebuilt with First Light: score, pillars, days, and targets |
| US-0032: First Light Nutrition | [US-0032-first-light-nutrition.md](requirements/user-stories/US-0032-first-light-nutrition.md) | Story: Nutrition diary, lookup, scanner, saved meals, custom foods, targets, and quick-log shortcuts rebuilt with First Light |
| US-0033: First Light Workouts | [US-0033-first-light-workouts.md](requirements/user-stories/US-0033-first-light-workouts.md) | Story: workout history, templates, logger, session detail, catalog, and insights rebuilt with First Light |
| US-0034: First Light Profile and Integrations | [US-0034-first-light-profile-integrations.md](requirements/user-stories/US-0034-first-light-profile-integrations.md) | Story: `Profile`, `Integrations`, health data consent, and the select field rebuilt with First Light |
| US-0035: First Light Access and Onboarding | [US-0035-first-light-access-onboarding.md](requirements/user-stories/US-0035-first-light-access-onboarding.md) | Story: sign-in, sign-up, recovery, verification, first profile, and startup screens rebuilt with First Light |
| US-0036: First Light Cleanup and Release to `main` | [US-0036-first-light-cleanup.md](requirements/user-stories/US-0036-first-light-cleanup.md) | Story: old tokens, fonts, and rules removed, and the redesign merged into `main` |
| US-0037: Versioned Health Data Consent | [US-0037-health-consent-versioning.md](requirements/user-stories/US-0037-health-consent-versioning.md) | Story: versioned health data consent with a text that matches what is stored |
| US-0038: Clear Dock and Buttons | [US-0038-clear-dock-buttons.md](requirements/user-stories/US-0038-clear-dock-buttons.md) | Story: dock light inside its shape and every button recognizable as a button |
| US-0039: Collapsible Exercise Editing | [US-0039-collapsible-exercise-editing.md](requirements/user-stories/US-0039-collapsible-exercise-editing.md) | Story: exercises that collapse to a summary while editing, and an animated change of order |
| US-0040: Shared Food Library and Photos | [US-0040-shared-food-library-photos.md](requirements/user-stories/US-0040-shared-food-library-photos.md) | Story: foods found online shared by all users, a personal food list, and food photos |
| US-0041: Meal Pages | [US-0041-meal-pages.md](requirements/user-stories/US-0041-meal-pages.md) | Story: one page per meal slot, and a diary that only summarizes the meals |
| US-0042: Body Data and Suggested Targets | [US-0042-body-data-suggested-targets.md](requirements/user-stories/US-0042-body-data-suggested-targets.md) | Story: optional body data and daily targets the app can suggest from it |
| US-0043: Session Report | [US-0043-session-report.md](requirements/user-stories/US-0043-session-report.md) | Story: session detail with a general summary, one section per exercise with its trend, and estimated calories |
| US-0044: Home for a Past Day | [US-0044-home-past-day.md](requirements/user-stories/US-0044-home-past-day.md) | Story: `Home` with the data of a past day chosen from its date |
| US-0045: Symbols and Figures | [US-0045-symbols-figures-dock.md](requirements/user-stories/US-0045-symbols-figures-dock.md) | Story: icons and line figures in place of redundant text |
| V1 Auth, Onboarding & Profile Design | [v1-auth-onboarding-profile.md](designs/features/v1-auth-onboarding-profile.md) | Technical design of the V1 vertical slice |
| V1.1 App Shell, Avatar & Theme Design | [v1-1-app-shell-avatar-theme.md](designs/features/v1-1-app-shell-avatar-theme.md) | Technical design of the V1.1 shell, avatar, and appearance persistence |
| US-0004 Workouts Core Design | [us-0004-workouts-core.md](designs/features/us-0004-workouts-core.md) | Technical design of Workouts Core (schema, API, mobile stack) |
| US-0005 Workout Templates Design | [us-0005-workout-templates.md](designs/features/us-0005-workout-templates.md) | Technical design of private reusable workout templates and weight suggestions |
| US-0014 Samsung Health Import Design | [us-0014-samsung-health-export-import.md](designs/features/us-0014-samsung-health-export-import.md) | Technical design of the health data archive, export import, and External Activities |
| US-0019 Full Health Data Archive Design | [us-0019-full-health-data-archive.md](designs/features/us-0019-full-health-data-archive.md) | Design addendum: storage measurement, category and record rules, chunked upload |
| US-0020 Nutrition Core & Saved Meals Design | [us-0020-nutrition-core.md](designs/features/us-0020-nutrition-core.md) | Technical design of Nutrition Core, Open Food Facts proxy, inline snapshots, barcode scan, and Saved Meals |
| US-0024 Exercise Insights Design | [us-0024-exercise-insights.md](designs/features/us-0024-exercise-insights.md) | Technical design of per-exercise insights, record timeline, e1RM, entry points |
| US-0028 Weekly Observatory Briefing Design | [us-0028-weekly-observatory-briefing.md](designs/features/us-0028-weekly-observatory-briefing.md) | Technical design (Approved) of the weekly Alignment Score: scoring rules, archive reads, API, `Home` hero card, briefing screen |
| US-0042 Body Data & Energy Rules Design | [us-0042-body-data.md](designs/features/us-0042-body-data.md) | Technical design of private body data, suggested daily targets, and estimated workout calories burned |
| Design System: First Light | [DESIGN_SYSTEM.md](designs/DESIGN_SYSTEM.md) | Visual identity, ten themes, data spectrum, typography, motion, components |
| ADR-0001: Auth Boundary, JWKS & psycopg RLS | [ADR-0001-auth-jwks-psycopg-rls.md](architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) | Auth boundary, JWKS verification, RLS role |
| ADR-0002: Session Storage, Web SPA & OpenAPI Client | [ADR-0002-session-persistence-web-client-contract.md](architecture/adr/ADR-0002-session-persistence-web-client-contract.md) | Web SPA mode, session storage, generated client |
| ADR-0003: Health Data Archive, Source Rules, Consent & Upload | [ADR-0003-health-data-archive-source-rules-consent-upload.md](architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md) | Per-user JSONB archive, source and overlap rules, versioned consent, client-driven upload |
| ADR-0004: Open Food Facts Proxy, In-Process Cache & Snapshots | [ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md](architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md) | Application-plane Open Food Facts proxy, bounded in-process LRU/TTL cache, and immutable per-user snapshots |
| ADR-0005: Shared Food Library, Personal List & Photos | [ADR-0005-shared-food-library-photos.md](architecture/adr/ADR-0005-shared-food-library-photos.md) | Shared read-only Open Food Facts library, owner-only personal food list, post-commit refresh, and allowlisted thumbnail loading |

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
| EGM Plugin Reference | [EGM_REFERENCE.md](operations/EGM_REFERENCE.md) | On-demand reference for EGM plugin skills, invocation modes, and review rubrics |
| Model Selection & Delegation Routing | [MODEL_ROUTING.md](operations/MODEL_ROUTING.md) | Harness-neutral routing rules and tiers |
| Antigravity Model Mapping | [harness/antigravity.md](operations/harness/antigravity.md) | Antigravity models per tier, subagent roles, delegation report, and active audit hooks |
| Claude Code Model Mapping | [harness/claude-code.md](operations/harness/claude-code.md) | Claude models per tier, project agents, task size and context budget |
| Task Sync & Archive CLI | [task-sync.mjs](../scripts/task-sync.mjs) | Syncs task statuses to GitHub Issues/Project v2, archives done tasks, and sweeps merged PRs |
| Governance Validator CLI | [verify-governance.mjs](../scripts/verify-governance.mjs) | Validates forbidden files, `docs/INDEX.md` coverage, relative Markdown links, active task DoR limits, and skill wrappers |
| Delegation Report Script | [delegation-report.mjs](../scripts/agent-audit/delegation-report.mjs) | Reports subagent delegations from Antigravity and Claude Code transcripts (metadata only) |
| Stop Hook Report Helper | [hook-stop-report.mjs](../scripts/agent-audit/hook-stop-report.mjs) | Active Antigravity `Stop` hook generating per-session delegation reports to `.dev/logs/session-delegation-report.md` |
| PreToolUse Audit Helper | [hook-pre-invoke-subagent.mjs](../scripts/agent-audit/hook-pre-invoke-subagent.mjs) | Active Antigravity `PreToolUse` hook auditing and enforcing `Model` on `invoke_subagent` calls |
| Antigravity Safety Guard Hook | [hook-antigravity-guard.mjs](../scripts/agent-audit/hook-antigravity-guard.mjs) | Active Antigravity `PreToolUse` guard blocking secret reads, force pushes, and unapproved doc edits |
| Agent Require Model & Effort Hook | [hook-agent-require-model.mjs](../scripts/agent-audit/hook-agent-require-model.mjs) | Active Claude Code `PreToolUse` hook requiring explicit `model` and `effort` on `Agent` delegations |
| Implementer Scope & Git Guard Hook | [hook-implementer-scope-guard.mjs](../scripts/agent-audit/hook-implementer-scope-guard.mjs) | Active Claude Code `PreToolUse` hook enforcing `area-implementer` secret, doc, and Git guardrails |
| Reviewer Read-only Git Hook | [hook-reviewer-readonly-bash.mjs](../scripts/agent-audit/hook-reviewer-readonly-bash.mjs) | Active `PreToolUse` guard limiting `independent-reviewer` Bash to read-only Git |
| SubagentStop Delegation Log Hook | [hook-subagent-stop-log.mjs](../scripts/agent-audit/hook-subagent-stop-log.mjs) | Active `SubagentStop` hook upserting one metadata row per subagent into the Git-ignored `.dev/logs/delegations.md` |
| Antigravity Hooks Config | [hooks.json](../.agents/hooks.json) | Workspace `PreToolUse` and `Stop` hook wiring for Antigravity |
| GitHub Task Planner Skill | [SKILL.md](../.agents/skills/github-task-planner/SKILL.md) | Decomposes approved stories into tasks, Issues, and Project items |
| GitHub Task Runner Skill | [SKILL.md](../.agents/skills/github-task-runner/SKILL.md) | Runs `Ready` tasks with isolated implementation and review subagents |
| Claude Code Adapter Layer | [.claude/skills/](../.claude/skills/) · [.claude/rules/](../.claude/rules/) · [.claude/agents/](../.claude/agents/) | Skill wrappers, per-area rule pointers (`api`, `api-client`, `mobile`, `supabase`), implementer/reviewer agents |
| ADR Template | [ADR_TEMPLATE.md](templates/ADR_TEMPLATE.md) | Template for ADRs |
| User Story Template | [USER_STORY_TEMPLATE.md](templates/USER_STORY_TEMPLATE.md) | Template for user stories |
| Task Template | [TASK_TEMPLATE.md](templates/TASK_TEMPLATE.md) | Template for atomic tasks |
| Pull Request Template | [pull_request_template.md](../.github/pull_request_template.md) | Checklist for every pull request |
| Git Hooks | [.githooks/](../.githooks/) | `pre-commit` and `pre-push` hooks protecting `main` |
| Claude Code Settings | [settings.json](../.claude/settings.json) | Project permission rules (`deny`/`ask`) and hooks for Claude Code |
| GitHub Story Issue Template | [user_story.yml](../.github/ISSUE_TEMPLATE/user_story.yml) | Issue form mirroring the story template |
| GitHub Task Issue Template | [task.yml](../.github/ISSUE_TEMPLATE/task.yml) | Issue form mirroring the task template |
| GitHub CI Workflow | [ci.yml](../.github/workflows/ci.yml) | Path-filtered PR and main-push CI running mobile, api, api-client, scripts, and governance checks |
| GitHub Post-Merge Sweep Workflow | [post-merge-sweep.yml](../.github/workflows/post-merge-sweep.yml) | Post-merge workflow running `task-sync sweep` on pushes to `main` and opening cleanup PRs |

## Maintenance Rules

1. Register every new permanent document in `docs/` or `README.md` contract here in the same change; tasks are excluded.
2. Temporary drafts (e.g., in `.dev/docs/` or the harness artifact directory) must not be indexed until approved by the user.
3. Mark a superseded document `Deprecated` or `Superseded` in its own file, with a link to its replacement, and update or remove its row here.
4. All permanent documents and contracts must be written in **English** per [AGENTS.md](../AGENTS.md).
5. Listing in this index does not imply approval; check the `Status` field in the document itself (precedence per [AGENTS.md](../AGENTS.md)).
