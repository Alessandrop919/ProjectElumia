# Multi-Agent Collaborative Workflow (`AGENT_WORKFLOW.md`)

This document defines how multiple AI agents collaborate with the human user on `ProjectElumia`. It is independent of AI providers, models, and execution harnesses. Concrete tooling mappings for the active environment are maintained separately in [AGENT_TOOLING.md](../operations/AGENT_TOOLING.md).

## Logical Roles

| Role | Core Responsibilities | Typical Outputs |
| :--- | :--- | :--- |
| **Product / Requirements Analyst** | Formalizes user-approved product vision into `docs/product/PRODUCT_BRIEF.md` and derives clear user stories with acceptance criteria and *Out of Scope*. | `docs/product/PRODUCT_BRIEF.md`, files in `docs/requirements/user-stories/` |
| **Architecture / Design Author** | Authors technical briefs/designs and drafts ADRs for significant architectural choices. | Files in `docs/designs/`, `docs/designs/features/`, `docs/architecture/adr/` |
| **Area Implementer** | Implements scoped changes within its assigned area (`apps/mobile`, `apps/api`, `supabase`, `packages/api-client`). | Source code, migrations, local tests |
| **Independent Reviewer** | Performs critical review in an isolated context separate from the author, checking simplicity, security, requirement alignment, and completeness. | Structured review report |
| **Verification / QA Agent** | Executes tests, typechecks, linters, and reference checks; reports only observed outcomes after the final edit. | Verification report |
| **Orchestrator** | Coordinates parallel tasks across non-overlapping areas, validates handoffs, and consolidates outcomes for the user. | Coordination plan and summary |

**Final Authority:** the human user is the sole decision-maker on product goals, ADR acceptance, new dependencies or external services, database/security changes, and Git operations (`commit`, `push`, branching).

## Work Lifecycle

### Phase 1 — Product Definition and Requirements Analysis (Mandatory Human Input)
1. The user provides or approves the product vision or functional objective.
2. The *Product / Requirements Analyst* formalizes or updates the canonical product vision in `docs/product/PRODUCT_BRIEF.md` and authors User Stories in `docs/requirements/user-stories/` using [USER_STORY_TEMPLATE.md](../templates/USER_STORY_TEMPLATE.md) (each pointing to `docs/product/PRODUCT_BRIEF.md`).
3. **Human Gate:** the user approves the product brief, requirements, and scope before design or coding begins.

### Phase 2 — Technical Design and ADRs
1. For non-trivial changes or features spanning multiple areas (`mobile`, `api`, `supabase`), the *Architecture / Design Author* writes a technical design document in `docs/designs/` (cross-cutting system designs) or `docs/designs/features/` (feature-specific designs) and any required ADRs in `Proposed` status in `docs/architecture/adr/` using [ADR_TEMPLATE.md](../templates/ADR_TEMPLATE.md).
2. An *Independent Reviewer* (in an isolated context) audits the design and flags gaps, hidden assumptions, or violations of initial stack boundaries.
3. **Human Gate:** the user approves the design and any transition of an ADR to `Accepted`.

### Phase 3 — Task Decomposition, DoR Check, and Issue Sync
1. Each approved User Story (or explicit technical/governance request) is decomposed into atomic tasks in `docs/delivery/tasks/` using [TASK_TEMPLATE.md](../templates/TASK_TEMPLATE.md), ensuring no two parallel agents edit the same files concurrently.
2. Every task is verified against [DEFINITION_OF_READY.md](DEFINITION_OF_READY.md) before moving to `Ready` or `In Progress`.
3. **Dual-mirror tracking:** canonical Markdown files in `docs/requirements/user-stories/` and `docs/delivery/tasks/` remain the versioned source of truth in Git and are mirrored 1:1 to repository GitHub Issues (using [`.github/ISSUE_TEMPLATE/`](../../.github/ISSUE_TEMPLATE/)) and the repository Kanban board (`Draft`, `Ready`, `In Progress`, `In Review`, `Blocked`, `Done`), recording the Issue number back in each Markdown file.

### Phase 4 — Scoped Area Implementation
1. The assigned agent checks `git status` and the active branch (confirming with the user before creating a working branch `feat/*`, `fix/*`, `docs/*`, or `chore/*` if currently on `main`), and reads [AGENTS.md](../../AGENTS.md), the target area `AGENTS.md` ([apps/mobile/AGENTS.md](../../apps/mobile/AGENTS.md), [apps/api/AGENTS.md](../../apps/api/AGENTS.md), or [supabase/AGENTS.md](../../supabase/AGENTS.md)), and the `README.md` contracts of the target area.
2. Applies strictly the changes required by the task, using the mandated package managers (`pnpm` at root, `npx expo install` in `apps/mobile/`, `uv` in `apps/api/`).
3. An *Area Implementer* **must not autonomously modify** approved documents in `docs/product/`, `docs/requirements/`, `docs/designs/`, or `docs/architecture/`: if an instruction conflict, missing requirement, or need to update approved docs arises, it stops, reports the issue, and awaits human approval.

### Phase 5 — Technical Verification
1. The *Area Implementer* or *Verification / QA Agent* runs every verification check mandated by the touched area's `AGENTS.md` ([apps/mobile/AGENTS.md](../../apps/mobile/AGENTS.md) including `npx jest`, [apps/api/AGENTS.md](../../apps/api/AGENTS.md), [supabase/AGENTS.md](../../supabase/AGENTS.md)) and [packages/api-client/README.md](../../packages/api-client/README.md) (`@elumia/api-client` build/typecheck when OpenAPI changes) after the final edit, without triggering or accepting unapproved automatic package downloads.
2. Reports exclusively commands actually executed and their observed outcomes; if a test suite is not yet configured for an area, states that explicitly.

### Phase 6 — Independent Review
1. Prior to closure, an *Independent Reviewer* without the author's conversation history audits the diff, executed tests, requirement adherence, and security compliance.
2. Blocking findings return to the author for resolution and re-verification.

### Phase 7 — Closure (DoD) and Final Human Gate
1. Full check against [DEFINITION_OF_DONE.md](DEFINITION_OF_DONE.md) and update of [docs/INDEX.md](../INDEX.md) if permanent documents were added, moved, or removed.
2. Synchronization of the local task file, mirrored GitHub Issue (with a structured handoff comment), and Kanban board item to `In Review`, leaving all verified edits in the local working tree.
3. Delivery of a concise summary to the user listing modified files, verification results, Issue links, and any open items.
4. **Human Gate:** final review, Git operations (`git add`, `git commit`, `git push`), Pull Request creation/merge into `main` (using [`.github/pull_request_template.md`](../../.github/pull_request_template.md)), and final Issue closure (`Done`) remain under human control or explicit user instruction. Direct commits or pushes to `main` are prohibited.

## Handoff Rules

Every handoff between agents must be self-contained and grounded in repository files rather than implicit session memory. A valid handoff always specifies:

- **Identifier:** reference User Story / Task ID.
- **File state:** exact list of files read, created, modified, or deleted.
- **Verified decisions & assumptions:** what was confirmed from code or approved docs.
- **Executed verifications:** exact commands run and observed outcomes (or declared absence of a test suite).
- **Not checked / Skipped:** 1–2 concise lines noting any relevant flow, device, edge case, or load condition not verified (or `none`).
- **Open risks or blockers:** any discrepancies, config conflicts, or decisions requiring human input.

## Handling Conflicts and Drift

- When an agent detects drift between code and documentation, it **never guesses** the intended truth: it documents the discrepancy, cites the highest-priority source of truth per [AGENTS.md](../../AGENTS.md), and asks for confirmation whenever a contract or architectural change is needed.
- Practical guidance on structured workflows, isolated-context reviews, and drift reports in the current environment is provided in [AGENT_TOOLING.md](../operations/AGENT_TOOLING.md).
