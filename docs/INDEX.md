# Documentation Index (`docs/INDEX.md`)

This index is the central documentation map for `ProjectElumia`. Every agent and collaborator must consult it to locate active governance, contracts, and specifications, and must update it whenever permanent documents are added, moved, or deprecated.

## Active Documents

| Document | Path | Responsibility | Status |
| :--- | :--- | :--- | :--- |
| Root Agent Instructions | [AGENTS.md](../AGENTS.md) | Permanent monorepo rules, English-only standard, stack boundaries, security, and human gates | Active |
| Root Blueprint (Hay) | [README.md](../README.md) | Monorepo overview, subsystem boundaries, global invariants, and verification status | Active |
| Applications Blueprint (Hay) | [apps/README.md](../apps/README.md) | Intermediate EGM index of executable applications (`api`, `mobile`) | Active |
| Backend API Contract | [apps/api/README.md](../apps/api/README.md) | EGM contract for the `apps/api` workspace (`uv` manifest, invariants, verification) | Active |
| API `src` Layout Blueprint | [apps/api/src/README.md](../apps/api/src/README.md) | Intermediate EGM index of `apps/api/src/` | Active |
| FastAPI Package Contract | [apps/api/src/api/README.md](../apps/api/src/api/README.md) | EGM (*Peanuts*) contract of the `api` ASGI package (`GET /health`) | Active |
| API Test Suite Contract | [apps/api/tests/README.md](../apps/api/tests/README.md) | EGM (*Peanuts*) contract of the `pytest` suite (`test_health.py`) | Active |
| Mobile Agent Instructions | [apps/mobile/AGENTS.md](../apps/mobile/AGENTS.md) | Area-specific rules for Expo SDK 58, React Native, Expo Router, ESLint, and EAS | Active |
| Mobile Client Contract | [apps/mobile/README.md](../apps/mobile/README.md) | EGM (*Peanuts*) contract of the `mobile` workspace (excluding temporary starter demo files) | Active |
| Documentation Index | [INDEX.md](INDEX.md) | Central map of `docs/` and repository contracts | Active |
| Multi-Agent Workflow | [AGENT_WORKFLOW.md](delivery/AGENT_WORKFLOW.md) | Logical roles, delivery phases, handoffs, agent constraints, and human approval gates | Active |
| Definition of Ready | [DEFINITION_OF_READY.md](delivery/DEFINITION_OF_READY.md) | Minimum readiness criteria before starting story/task implementation | Active |
| Definition of Done | [DEFINITION_OF_DONE.md](delivery/DEFINITION_OF_DONE.md) | Mandatory completion and verification criteria prior to closure | Active |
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
| `docs/product/` (`PRODUCT_BRIEF.md`) | Single canonical root document (`docs/product/PRODUCT_BRIEF.md`) for product vision, goals, and approved scope referenced by all `US-NNNN` | Empty (product not yet defined) |
| `docs/requirements/` | Approved requirements container | Contains `user-stories/` |
| `docs/requirements/user-stories/` | Approved user stories authored with [USER_STORY_TEMPLATE.md](templates/USER_STORY_TEMPLATE.md) | Empty (no user stories created yet) |
| `docs/designs/` | Approved cross-cutting technical briefs and system design documents (EGM standard) | Contains `features/` subdirectory (no designs created yet) |
| `docs/designs/features/` | Approved feature-specific technical designs | Empty |
| `docs/architecture/` | Approved architectural documentation container | Contains `adr/` |
| `docs/architecture/adr/` | Architectural Decision Records authored with [ADR_TEMPLATE.md](templates/ADR_TEMPLATE.md) | Empty (no ADRs created yet) |
| `docs/delivery/` | Delivery lifecycle governance (`AGENT_WORKFLOW`, `DoR`, `DoD`) | Populated |
| `docs/delivery/tasks/` | Atomic implementation tasks authored with [TASK_TEMPLATE.md](templates/TASK_TEMPLATE.md) | Empty (no tasks created yet) |
| `docs/operations/` | Operational runbooks and agent tooling mappings | Populated ([AGENT_TOOLING.md](operations/AGENT_TOOLING.md)) |
| `docs/templates/` | Reusable Markdown templates for ADRs, user stories, and tasks | Populated |

## Temporary EGM Bootstrap Exclusions

`apps/mobile/scripts/` and `apps/mobile/src/**` currently hold only the temporary `create-expo-app` demo starter and remain excluded from permanent component `README.md` contracts until the starter is reset and replaced by approved product code.

## Maintenance Rules

1. Every new permanent document in `docs/` or `README.md` contract must be registered in the *Active Documents* table within the same change that introduces it.
2. Temporary working drafts (e.g., in `.dev/docs/` or the harness artifact directory) must not be indexed here until approved by the user.
3. Superseded documents must be explicitly marked `Deprecated` or `Superseded` with a link to their replacement, leaving no ambiguous references.
4. All permanent documents and contracts must be written in **English** per [AGENTS.md](../AGENTS.md).
