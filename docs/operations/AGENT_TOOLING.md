# Agent Tooling and Portability (`AGENT_TOOLING.md`)

This is the only document in the project that describes the tools specific to the current agentic environment and their mapping to other harnesses. All remaining governance ([AGENTS.md](../../AGENTS.md), [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md), templates, and checklists) stays neutral with respect to providers, models, and proprietary tools.

## Current Context and Portability Goal

- **Current environment:** the project is developed in **Antigravity** using Google models.
- **Portability horizon:** the documentation architecture is designed to support switching to or running in parallel with other agentic harnesses such as **Claude Code** or **Codex** without rewriting project governance.

## Installed EGM Plugin

The local environment includes the **Elephant-Goldfish Model (`egm`)** plugin, version `0.1.1` (`Apache-2.0` license, repository `https://github.com/google/elephant-goldfish-model`), typically located in Antigravity's global plugin directory (`~/.gemini/config/plugins/egm/`).

The EGM model separates two cognitive roles:
- **Elephant (full context):** the primary agent that retains working memory, gathers requirements, drafts documents, and applies code changes.
- **Goldfish (clean context):** independent subagents operating with zero parent conversation history to surface omissions, implicit assumptions, inconsistencies, and unmitigated risks.

## Available EGM Skills

Every skill in the plugin declares `disable-model-invocation: true` in its `SKILL.md`: **skills never activate automatically** and require explicit user invocation.

| Skill | Purpose | When to Use |
| :--- | :--- | :--- |
| `egm-bootstrap` | Generates or updates directory contracts (`README.md` or `EGM.md`) using *Peanuts* (leaf) and *Hay* (root/intermediate blueprint) formats. | To map verified interfaces, invariants, and side effects of existing code. |
| `egm-brainstorm` | Interactive ideation turning rough ideas into structured hypotheses and producing a *concepts brief* / RFC. | At initial product definition (`docs/product/PRODUCT_BRIEF.md`) or when exploring a new macro-feature. |
| `egm-draft` | Section-by-section guided authoring of a technical design document from an approved brief. | After requirement alignment and prior to implementation. |
| `egm-review` | Runs the multi-stage review protocol with Goldfish reviewers on design documents. | To validate a design doc or implementation plan before approval. |
| `egm-review-loop` | Runs an automated adversarial review loop against quality standards and templates, applying approved fixes. | For iterative audits on design docs, specs, plans, or README contracts. |
| `egm-resolve` | Structured ingestion of Goldfish deficiency reports with interactive resolution of fixes and open items. | After a Goldfish review to resolve findings traceably. |
| `egm-drift-report` | Compares design documents or `README.md` contracts against actual code to detect drift and doc-to-code hallucinations. | After refactors, architectural changes, or periodic consistency audits. |
| `egm-lite` | Lightweight 5-step protocol for fast iterations, scoped spec updates, bug fixes, and refactors. | For small changes that do not warrant a full design document. |

### Explicit Invocation Modes

Because skills set `disable-model-invocation: true`, activation depends on the active harness:
1. **Antigravity App and Antigravity for IDEs:** the `/egm-*` slash syntax is not officially verified upstream (`docs/harnesses.md` in the EGM plugin). As an **operational project convention** (not an upstream rule), explicitly instruct the agent to read `~/.gemini/config/plugins/egm/skills/<skill-name>/SKILL.md` in full (note: standalone Antigravity IDE without isolated subagent delegation cannot run isolated Goldfish reviews).
2. **Claude Code and Antigravity CLI (`agy`):** invoke via the namespaced slash command `/egm:egm-<name>` (e.g., `/egm:egm-brainstorm`, `/egm:egm-draft`, `/egm:egm-review`).
3. **Codex:** select the target skill through the environment's *skill picker*.
4. **ChatGPT workspace:** for workspace-level imports, invoke skills via `@egm`.

Until a skill is explicitly requested by the user, the agent must not invoke it autonomously.

### Mapping Between `AGENT_WORKFLOW.md`, Native Templates, and EGM Review Rubrics

There is no static `DESIGN_TEMPLATE.md` in `docs/templates/` because the EGM ideation and drafting skills already provide native templates:
- `egm-brainstorm` structures briefs using the inline `concepts_brief.md` template defined in `skills/egm-brainstorm/SKILL.md`;
- `egm-draft` authors technical design documents using `skills/egm-draft/references/design_doc.md` (without evaluating the draft against `zoom-out-standard.md` during initial drafting).

The **five** files under `~/.gemini/config/plugins/egm/resources/document_standards/` are **review rubrics** (not authoring templates) consumed by `egm-review` and `egm-review-loop`:
- `zoom-out-standard.md` — architectural simplicity, minimalism, and reuse (`egm-review` Stage 5 and Stage 8; `egm-review-loop`);
- `feature-spec-standard.md` — functional and architectural specification completeness (`egm-review` Stage 7; `egm-review-loop`);
- `implementation-readiness-standard.md` — unambiguous executability of implementation plans (`egm-review` Stage 9; `egm-review-loop`);
- `heilmeier-standard.md` — clarity of problem statement, objectives, risks, and success criteria for proposals/RFCs (`egm-review-loop`);
- `re-implementation-standard.md` — zero-assumption accuracy when documenting existing code (`egm-review-loop`).

#### Canonical Product Root Convention (`docs/product/PRODUCT_BRIEF.md`)

To avoid ambiguity between `docs/product/` and `docs/designs/`:
- **`docs/product/PRODUCT_BRIEF.md`** is the **single canonical root document** for overall product vision, target users, value proposition, and approved product scope (produced via `egm-brainstorm` and approved by the user). Every User Story (`US-NNNN` in `docs/requirements/user-stories/`) links back to `docs/product/PRODUCT_BRIEF.md`.
- **`docs/designs/`** and **`docs/designs/features/`** hold technical RFCs/briefs and design documents for cross-cutting architecture or individual features once the product vision exists.

| Phase in `AGENT_WORKFLOW.md` | Authoring Skill & Template | Review Rubrics (`egm-review` / `egm-review-loop`) | Approved Repository Destination |
| :--- | :--- | :--- | :--- |
| **Phase 1 — Analysis & Product Concept** | `egm-brainstorm` (inline `concepts_brief.md`) + `USER_STORY_TEMPLATE.md` | Optional: `heilmeier-standard.md` via `egm-review-loop` | Canonical product vision in `docs/product/PRODUCT_BRIEF.md`; user stories in `docs/requirements/user-stories/` |
| **Phase 2 — Technical Design & ADR** | `egm-draft` (`skills/egm-draft/references/design_doc.md`) + `ADR_TEMPLATE.md` (optional feature RFC via `egm-brainstorm`) | `egm-review` (`zoom-out-standard.md`, `feature-spec-standard.md`, `implementation-readiness-standard.md`) + `egm-resolve` | Cross-cutting designs in `docs/designs/`, feature designs in `docs/designs/features/`, ADRs in `docs/architecture/adr/` |
| **Phase 3 — Readiness & Tasks** | `TASK_TEMPLATE.md` + `github-task-planner` (`.agents/skills/github-task-planner/SKILL.md`) | Checked against `implementation-readiness-standard.md` (in `egm-review` Stage 9 or via `egm-review-loop`) | Atomic tasks in `docs/delivery/tasks/` mirrored to GitHub Issues + Project v2 (`#1`) |
| **Phases 4–6 — Scoped Execution & Review** | `github-task-runner` (`.agents/skills/github-task-runner/SKILL.md`) or `egm-lite` | Isolated Reviewer Subagent + `egm-review-loop` (with target-appropriate rubric) | Area code verified locally (`In Review` on GitHub Issue + Project v2) + temporary drafts in `.dev/docs/` or harness scratch dir |
| **Code Contract Alignment** | `egm-bootstrap` (`skills/egm-bootstrap/references/templates.md`) | `egm-drift-report` / `re-implementation-standard.md` via `egm-review-loop` | `README.md` contracts (*Peanuts* and *Hay*) on stable code directories within approved scope |

## Goldfish Reviewers (8 Review Personas)

The `egm` plugin provides 8 specialized reviewers, each targeting a distinct critical dimension:

| Agent Name | Persona File (`agents/`) | Role | Review Focus |
| :--- | :--- | :--- | :--- |
| `egm-zoom-out` | `agents/zoom_out.md` | Skeptical Architect | High-altitude simplicity, minimalism, YAGNI, reuse of existing code. |
| `egm-comprehension` | `agents/comprehension.md` | Naive Reader | Zero assumed institutional knowledge; flags undefined terms, acronyms, and logic gaps. |
| `egm-design` | `agents/design_critic.md` | Hostile Design Critic | System architecture, scalability, infrastructure economics, and unmitigated risks. |
| `egm-codebase-details` | `agents/codebase_details.md` | Pedantic Technical Quality Auditor | Exact verification against actual repository code and installed libraries. |
| `egm-implementation-readiness` | `agents/implementation_readiness.md` | Pragmatic Tech Lead | Ensures plans are executable without ambiguity and leave no open design choices to implementers. |
| `egm-inventive-catalyst` | `agents/inventive_catalyst.md` | Inventive Problem-Solver | Applies TRIZ principles to eliminate system-level contradictions without compromise. |
| `egm-structural` | `agents/structural.md` | Structural Layout Validator | Heading hierarchy, symmetry, Markdown formatting, and template compliance. |
| `egm-style` | `agents/style.md` | Technical Copy Editor | Clarity, precision, brevity, objective framing, and removal of fluff. |

> **Codex Portability Note (`egm-design` -> `agents/design_critic.md`):** in harnesses that do not register named personas (such as **Codex**), generic subagents read the Markdown file in `agents/` directly. While all other personas strip the `egm-` prefix directly, `egm-design` maps to **`agents/design_critic.md`** (not `agents/design.md`, as documented in `docs/codex.md` of the EGM plugin).

## EGM Orchestrators (2 Coordination Agents)

| Agent Name | Persona File (`agents/`) | Role | Responsibility |
| :--- | :--- | :--- | :--- |
| `egm-bootstrap-orchestrator` | `agents/bootstrap_orchestrator.md` | Bootstrap Orchestrator | Analyzes directory trees, partitions subtrees, coordinates workers, and compiles code-accurate Peanuts/Hay contracts. |
| `egm-synthesizer` | `agents/synthesizer.md` | Swarm Compiler & Aggregator | Coordinates parallel Goldfish reviewers, deduplicates findings, and compiles consolidated reports. |

## Subagent Usage Rules

1. **Context Isolation (Goldfish Isolation):** every review subagent must start in a fresh context without parent conversation history. If the active harness cannot spawn isolated subagents, stop and report that limitation to the user rather than simulating a Goldfish review in the main context.
2. **Clear, Verifiable Scope:** every subagent prompt must state the goal, target files/directories, non-negotiable constraints, and expected output format.
3. **Parallelism Caps and Broad-Scope Gates:** during bootstrap or review workflows across large trees (e.g., `egm-bootstrap` exceeding 15 subdirectories or a cap of 5 parallel workers/scouts), obtain explicit user confirmation before launching wide fan-outs.
4. **Nesting Support:** where the harness supports nested subagents (e.g., Antigravity via `invoke_subagent` or Claude Code via the Agent tool within runtime limits), `egm-synthesizer` may be used; where nesting is unsupported, the primary agent launches individual reviewers directly.
5. **Host Instruction File Exposure:** in some harnesses (including Antigravity and Codex), project `AGENTS.md` files are automatically injected into isolated subagent contexts. Therefore, [AGENTS.md](../../AGENTS.md) must contain only stable workspace governance rules — never product assumptions or architectural proposals that Goldfish reviewers must remain free to challenge.

## Subagent Model Selection

Subagents must not implicitly inherit the parent conversation's model. For each subagent, the orchestrating agent selects an abstract capability tier using the criteria below, then resolves it through the harness mapping table. Tier names are harness-neutral; concrete model identifiers appear only in the mapping table of this file.

### Tier Criteria

| Tier | Use for | Typical roles |
| :--- | :--- | :--- |
| **Economy** | Mechanical, low-ambiguity work: a single file, a narrow `File Scope`, small code/config/doc edits, no new logic branches. | Small-task implementers; `research` lookups; `browser` UI tasks; running checks and reporting results verbatim. |
| **Standard** | Multi-file changes or non-trivial logic within a single area; rubric-driven reviews. | Implementers; `egm-structural`, `egm-style`, `egm-comprehension`, `egm-codebase-details`, `egm-synthesizer`, `egm-bootstrap-orchestrator` and its workers. |
| **Deep** | Open-ended reasoning, trade-offs, cross-area design, or anything security-sensitive. | `egm-design`, `egm-zoom-out`, `egm-implementation-readiness`, `egm-inventive-catalyst`; ADR/design authoring; threat modeling. |

**Mandatory Deep (regardless of size):** changes to `supabase/` migrations, RLS policies, Auth/Storage configuration, secrets handling, API trust boundaries, or dependency manifests and lockfiles.

When in doubt between two tiers, pick the lower one and rely on escalation (rule 2), except for Mandatory Deep scopes.

### Harness Mapping (Antigravity)

| Tier | `invoke_subagent` `Model` | Notes |
| :--- | :--- | :--- |
| Economy | `flash_lite` (`flash` for code edits) | The `browser` subagent defaults to `flash`. |
| Standard | `flash` | |
| Deep | `pro`, or `inherit` only if the parent conversation already runs a deep-reasoning model | Never use `inherit` as a shortcut to avoid choosing a tier. |

### Rules

1. **Declare the choice:** state the selected tier and resolved model in every subagent handoff and in the final task report.
2. **Escalation:** escalate one tier only for capability failures (incorrect output, failing independent review twice, or inability to complete a well-specified task). Blockers caused by missing requirements, permissions, or conflicting documents are never escalated: report them per [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md). If a Deep subagent fails, stop and ask the user.
3. **Reviewer floor:** an independent reviewer of a change must run at a tier at least equal to the implementer's tier.
4. **No silent fallback:** on quota or availability errors, report to the user instead of switching models autonomously.
5. **Precedence:** explicit user instruction > skill- or harness-mandated model > this table.
6. **Portability:** concrete model identifiers live only in the mapping table above; never in `AGENTS.md`, `docs/delivery/*`, or `docs/templates/*`. Abstract tier names may be referenced elsewhere.

## GitHub Issues, Project v2 Kanban, and Workspace Task Skills

Task planning and multi-subagent execution use a **dual-mirror** architecture backed by GitHub CLI (`gh`, requiring scopes `repo`, `workflow`, and `project`):

- **Canonical Git files:** `docs/requirements/user-stories/US-NNNN-<slug>.md` and `docs/delivery/tasks/TASK-NNNN-<slug>.md` (plus GitHub Issue form templates in [`.github/ISSUE_TEMPLATE/user_story.yml`](../../.github/ISSUE_TEMPLATE/user_story.yml) and [`.github/ISSUE_TEMPLATE/task.yml`](../../.github/ISSUE_TEMPLATE/task.yml)).
- **GitHub Project v2 Kanban board:** **ProjectElumia Delivery** (`Project #1`, owner `Alessandrop919`, URL `https://github.com/users/Alessandrop919/projects/1`, node ID `PVT_kwHOBdqvi84Bt-ji`, `Status` field ID `PVTSSF_lAHOBdqvi84Bt-jizhsFRrE`) linked to `Alessandrop919/ProjectElumia` with 6 columns matching [TASK_TEMPLATE.md](../templates/TASK_TEMPLATE.md): `Draft`, `Ready`, `In Progress`, `In Review`, `Blocked`, `Done`.
- **Standard Repository Labels:**
  - Type: `type:story`, `type:task`
  - Area: `area:mobile`, `area:api`, `area:supabase`, `area:api-client`, `area:docs`, `area:root`
  - Status: `status:draft`, `status:ready`, `status:in-progress`, `status:in-review`, `status:blocked`, `status:done`

### Active Workspace Skills (`.agents/skills/`)

Unlike the global EGM skills, workspace task skills omit `disable-model-invocation` so harnesses supporting progressive disclosure load them automatically when relevant:

| Skill | Path | Responsibility |
| :--- | :--- | :--- |
| `github-task-planner` | [`.agents/skills/github-task-planner/SKILL.md`](../../.agents/skills/github-task-planner/SKILL.md) | Decomposes approved User Stories or explicit user prompts into `docs/delivery/tasks/TASK-NNNN-<slug>.md`, creates linked GitHub Issues + native sub-issues, adds items to Project `#1`, and records `#Issue` numbers back in `docs/`. |
| `github-task-runner` | [`.agents/skills/github-task-runner/SKILL.md`](../../.agents/skills/github-task-runner/SKILL.md) | Schedules `Ready` tasks in disjoint parallel or dependency-ordered waves, runs isolated `Area Implementer` + `Independent Reviewer` subagents, posts structured handoff comments on GitHub Issues, moves cards to `In Review`, and stops locally before any `git commit` or `git push`. |

## Portability Principles Across Antigravity, Claude Code, and Codex

1. **Single Rule Source in `AGENTS.md`:** keep project rules in [AGENTS.md](../../AGENTS.md) (and area files such as [apps/mobile/AGENTS.md](../../apps/mobile/AGENTS.md)). Note that **Claude Code** reads `AGENTS.md` only when no `CLAUDE.md` exists; if a `CLAUDE.md` file is ever added, it should strictly point to `AGENTS.md` without duplicating rules.
2. **No Proprietary Tool Names in Governance Docs:** never mention `invoke_subagent`, `Agent`, `spawn_agent`, specific model IDs, or IDE-specific commands inside `AGENTS.md`, `docs/delivery/*`, or `docs/templates/*`. Describe capabilities abstractly (e.g., "independent review in an isolated context").
3. **Separation Between Drafts and Approved Docs:** store temporary working drafts outside the repository, in the harness artifact directory, or in `.dev/docs/` (excluded via [`.gitignore`](../../.gitignore) for local `EGM artifact directory: .dev/docs` usage); place only user-approved documents under `docs/`.
4. **Standard Shell-Verifiable Commands:** in operational docs and templates, always use reproducible CLI commands (`pnpm`, `npx`, `uv`, `git`, `gh`) rather than single-editor UI actions.
5. **Customization and Automation Directories:** `.agents/skills/` hosts the approved GitHub task orchestration skills (`github-task-planner`, `github-task-runner`), `.github/` hosts PR and Issue templates, while `.agents/agents/`, `.agents/rules/`, and `.github/workflows/` remain empty and reserved for future extensions upon explicit human approval.
