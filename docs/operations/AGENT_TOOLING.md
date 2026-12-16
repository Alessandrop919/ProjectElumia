# Agent Tooling and Portability (`AGENT_TOOLING.md`)

This document describes the tools specific to the current agentic environment and their mapping to other harnesses. Model tiering and delegation traceability rules live in [MODEL_ROUTING.md](MODEL_ROUTING.md); concrete model mappings live in [harness/antigravity.md](harness/antigravity.md) and [harness/claude-code.md](harness/claude-code.md). All remaining governance ([AGENTS.md](../../AGENTS.md), [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md), templates, and checklists) stays neutral with respect to providers, models, and proprietary tools.

## Current Context and Portability Goal

- **Current environment:** developed in **Antigravity** using Google models.
- **Portability horizon:** structured so the project can switch to or run in parallel with **Claude Code** or **Codex** without rewriting repository governance.

## Installed EGM Plugin

The local environment includes the **Elephant-Goldfish Model (`egm`)** plugin (`Apache-2.0`, `https://github.com/google/elephant-goldfish-model`), installed separately in each harness:

| Harness | Version | Location |
| :--- | :--- | :--- |
| Antigravity | `0.1.1` | global plugin directory `~/.gemini/config/plugins/egm/` |
| Claude Code (user scope) | `0.2.0` (commit `9e9b717`) | `~/.claude/plugins/cache/egm/egm/<version>/` |

Claude Code installation: `claude plugin marketplace add google/elephant-goldfish-model`, then `claude plugin install egm@egm` (requires Claude Code `2.1.271` or later). The `~/.gemini/...` paths below refer to Antigravity; in Claude Code the same `skills/`, `agents/`, and `resources/` folders live under the Claude location.

- **Elephant (full context):** primary agent retaining working memory, gathering requirements, drafting documents, and applying code changes.
- **Goldfish (clean context):** independent subagents operating with zero parent conversation history to surface omissions, implicit assumptions, inconsistencies, and unmitigated risks.

### Available EGM Skills

Every EGM skill declares `disable-model-invocation: true` in its `SKILL.md`: **skills never activate automatically** and require explicit user invocation.

| Skill | Purpose | When to Use |
| :--- | :--- | :--- |
| `egm-bootstrap` | Generates or updates directory contracts (`README.md` or `EGM.md`) using *Peanuts* (leaf) and *Hay* (root/intermediate blueprint) formats. | Mapping verified interfaces, invariants, and side effects of existing code. |
| `egm-brainstorm` | Interactive ideation turning rough ideas into a *concepts brief* / RFC. | Product definition (`docs/product/PRODUCT_BRIEF.md`) or exploring a new macro-feature. |
| `egm-draft` | Section-by-section guided authoring of a technical design document from an approved brief. | After requirement alignment and prior to implementation. |
| `egm-review` | Multi-stage review protocol with Goldfish reviewers on design documents. | Validating a design doc or implementation plan before approval. |
| `egm-review-loop` | Automated adversarial review loop against quality standards and templates, applying approved fixes. | Iterative audits on design docs, specs, plans, or README contracts. |
| `egm-resolve` | Structured ingestion of Goldfish deficiency reports with interactive resolution of findings. | Resolving Goldfish findings traceably after a review. |
| `egm-drift-report` | Compares design docs or `README.md` contracts against actual code to detect drift. | After refactors, architectural changes, or periodic consistency audits. |
| `egm-lite` | Lightweight 5-step protocol for fast iterations, scoped spec updates, bug fixes, and refactors. | Small changes that do not warrant a full design document. |
| `egm` (`0.2.0` only) | Entry point that starts or resumes EGM from the current task and routes to the skills above. | When unsure which EGM skill applies. |

#### Explicit Invocation Modes

1. **Antigravity App / Antigravity for IDEs:** `/egm-*` slash syntax is not verified upstream (`docs/harnesses.md` in the EGM plugin). As an operational convention, instruct the agent to read `~/.gemini/config/plugins/egm/skills/<skill-name>/SKILL.md` in full (standalone Antigravity IDE without isolated subagent delegation cannot run isolated Goldfish reviews).
2. **Claude Code and Antigravity CLI (`agy`):** `/egm:egm-<name>` (e.g., `/egm:egm-draft`, `/egm:egm-review`).
3. **Codex:** select the target skill through the *skill picker*.
4. **ChatGPT workspace:** invoke workspace-imported skills via `@egm`.

### Mapping Between `AGENT_WORKFLOW.md`, Native Templates, and EGM Review Rubrics

There is no static `DESIGN_TEMPLATE.md` in `docs/templates/` because EGM skills provide native templates: `egm-brainstorm` uses its inline `concepts_brief.md` template, and `egm-draft` uses `skills/egm-draft/references/design_doc.md` (without evaluating against `zoom-out-standard.md` during initial drafting).

The five files under `~/.gemini/config/plugins/egm/resources/document_standards/` are **review rubrics** (not authoring templates) consumed by `egm-review` and `egm-review-loop`:
- `zoom-out-standard.md` — simplicity, minimalism, and reuse (`egm-review` Stages 5 & 8; `egm-review-loop`)
- `feature-spec-standard.md` — functional and architectural completeness (`egm-review` Stage 7; `egm-review-loop`)
- `implementation-readiness-standard.md` — unambiguous plan executability (`egm-review` Stage 9; `egm-review-loop`)
- `heilmeier-standard.md` — problem statement, objectives, risks, and success criteria for RFCs (`egm-review-loop`)
- `re-implementation-standard.md` — zero-assumption accuracy when documenting existing code (`egm-review-loop`)

**Canonical product root:** `docs/product/PRODUCT_BRIEF.md` is the single canonical root for product vision and approved scope (all `US-NNNN` link back to it); `docs/designs/` and `docs/designs/features/` hold cross-cutting and feature technical designs.

| Phase in `AGENT_WORKFLOW.md` | Authoring Skill & Template | Review Rubrics (`egm-review` / `egm-review-loop`) | Approved Repository Destination |
| :--- | :--- | :--- | :--- |
| **Phase 1 — Analysis & Product Concept** | `egm-brainstorm` (`concepts_brief.md`) + `USER_STORY_TEMPLATE.md` | Optional: `heilmeier-standard.md` | `docs/product/PRODUCT_BRIEF.md`; `docs/requirements/user-stories/` |
| **Phase 2 — Technical Design & ADR** | `egm-draft` (`design_doc.md`) + `ADR_TEMPLATE.md` | `egm-review` (`zoom-out`, `feature-spec`, `implementation-readiness`) + `egm-resolve` | `docs/designs/`, `docs/designs/features/`, `docs/architecture/adr/` |
| **Phase 3 — Readiness & Tasks** | `TASK_TEMPLATE.md` + `github-task-planner` | `implementation-readiness-standard.md` | `docs/delivery/tasks/` mirrored to GitHub Issues + Project v2 (`#1`) |
| **Phases 4–6 — Scoped Execution & Review** | `github-task-runner` or `egm-lite` | Isolated Reviewer Subagent + `egm-review-loop` | Verified local area code (`In Review`); drafts in `.dev/docs/` or harness scratch dir |
| **Code Contract Alignment** | `egm-bootstrap` (`templates.md`) | `egm-drift-report` / `re-implementation-standard.md` | `README.md` contracts (*Peanuts* / *Hay*) on stable code directories |

## EGM Agents: Portability & Verified Antigravity Limitations

The 8 Goldfish review personas (`egm-zoom-out`, `egm-comprehension`, `egm-design`, `egm-codebase-details`, `egm-implementation-readiness`, `egm-inventive-catalyst`, `egm-structural`, `egm-style`) and 2 coordination workers (`egm-bootstrap-orchestrator`, `egm-synthesizer`) are registered directly by the EGM plugin. Two harness-specific behaviors must be observed:

- **Codex persona filename mapping (`egm-design` -> `agents/design_critic.md`):** in harnesses without named persona registration (such as **Codex**), generic subagents read Markdown files in `agents/` directly. While all other personas strip `egm-` directly, `egm-design` maps to **`agents/design_critic.md`** (not `agents/design.md`, per `docs/codex.md` in the EGM plugin).
- **Verified Antigravity limitations (`2026-12-13`):**
  - **`egm-synthesizer`** has no `invoke_subagent` tool in Antigravity and cannot spawn child reviewers; the Elephant launches individual reviewers directly with explicit `Model` parameters per [MODEL_ROUTING.md](MODEL_ROUTING.md).
  - **`egm-bootstrap-orchestrator`** lacks `invoke_subagent`, directory-listing, file-discovery, and shell tools in Antigravity (only `read_file`, `search_web`, `send_message`, `schedule`, `generate_image`, `manage_task`). Directory scouting must be performed by the Elephant or delegated to a subagent with discovery tools (e.g., built-in `research`) before passing file context to `egm-bootstrap-orchestrator`.

## EGM in Claude Code: Verified Behaviour (`2026-12-16`)

Observed in one smoke test (`egm-synthesizer` spawning one `egm-comprehension` reviewer, desktop app, automatic permission mode):

- **Isolation:** the reviewer did not receive the parent conversation, the root `AGENTS.md`, or user-level instructions. It had only `Read`, `Grep`, `Glob`, and the hand-back tool.
- **Isolation limits:** after reading a file under `supabase/`, the reviewer received that area's `AGENTS.md` and `.claude/rules/supabase.md`, despite `omitClaudeMd: true`; the session Git status (branch and recent commit subjects) was also present. Area instruction files must therefore stay as free of unapproved proposals as the root file.
- **Coordinator context:** `egm-synthesizer` is not isolated: it receives the root and user-level instructions and the user's request. Do not treat its own judgement as a Goldfish review.
- **Model:** a reviewer spawned without an explicit model ran on the synthesizer's model, not the main session's. Keep passing a model explicitly.
- **Reports:** the `EGM artifact directory: .dev/docs` line in `AGENTS.md` was honoured by the synthesizer without repeating it in the task.
- **Persona paths:** persona files drop the `egm-` prefix (`agents/comprehension.md`; `egm-design` -> `agents/design_critic.md`). Do not include a guessed path in a reviewer task.
- **Plugin read access:** persona files were read without a prompt in this mode. In stricter modes, the user adds read-only rules for the plugin folders as described in the plugin's `docs/claude.md`.

Not verified: `/egm:*` slash invocation, the `egm-bootstrap-orchestrator`, multi-reviewer runs, and other permission modes.

## Subagent Usage Rules

1. **Context Isolation (Goldfish Isolation):** every review subagent must start in a fresh context without parent conversation history. If the active harness cannot spawn isolated subagents, stop and report that limitation to the user rather than simulating a Goldfish review in the main context.
2. **Clear, Verifiable Scope:** every subagent prompt must state the goal, target files/directories, non-negotiable constraints, and expected output format.
3. **Parallelism Caps and Broad-Scope Gates:** before launching wide fan-outs (e.g., `egm-bootstrap` exceeding 15 subdirectories or more than 5 parallel workers/scouts), obtain explicit user confirmation.
4. **Nesting Support:** in Antigravity, the Elephant launches reviewers and scouts directly (see verified limitations above). In harnesses where nested subagents are supported (e.g., Claude Code via the Agent tool within runtime limits), coordination workers may spawn children directly.
5. **Host Instruction File Exposure:** Antigravity and Codex automatically inject `AGENTS.md` into isolated subagent contexts. Therefore, [AGENTS.md](../../AGENTS.md) must hold only stable workspace governance rules — never product assumptions or architectural proposals that Goldfish reviewers must remain free to challenge.
6. **Model Tiering & Traceability:** select capability tiers, pass an explicit model, and emit the verification footer per [MODEL_ROUTING.md](MODEL_ROUTING.md) and the active `harness/` file.

## GitHub Delivery Mirror & Workspace Task Skills

Task planning and execution use a dual-mirror setup backed by GitHub CLI (`gh`, requiring scopes `repo`, `workflow`, and `project`) and the **ProjectElumia Delivery** Project v2 board (`Project #1`, owner `Alessandrop919`, `https://github.com/users/Alessandrop919/projects/1`, node ID `PVT_kwHOBdqvi84Bt-ji`, `Status` field ID `PVTSSF_lAHOBdqvi84Bt-jizhsFRrE`). GitHub Issue forms live in [`.github/ISSUE_TEMPLATE/user_story.yml`](../../.github/ISSUE_TEMPLATE/user_story.yml) and [`.github/ISSUE_TEMPLATE/task.yml`](../../.github/ISSUE_TEMPLATE/task.yml).

Workspace skills in `.agents/skills/` omit `disable-model-invocation` for progressive disclosure and own the operational procedures, label taxonomy, and status transitions:
- [`github-task-planner`](../../.agents/skills/github-task-planner/SKILL.md) — decomposes approved stories/prompts into `docs/delivery/tasks/`, GitHub Issues, native sub-issues, and Project `#1` items.
- [`github-task-runner`](../../.agents/skills/github-task-runner/SKILL.md) — schedules `Ready` waves, runs isolated implementer + reviewer subagents, posts Issue handoff comments, and moves cards to `In Review`.

## Portability Principles Across Antigravity, Claude Code, and Codex

1. **Single Rule Source in `AGENTS.md`:** keep project rules in [AGENTS.md](../../AGENTS.md) and area `AGENTS.md` files. **Claude Code** reads `AGENTS.md` only when no `CLAUDE.md` exists; if `CLAUDE.md` is ever added, it must only point to `AGENTS.md`.
2. **No Proprietary Tool Names in Governance Docs:** never mention `invoke_subagent`, `Agent`, `spawn_agent`, concrete model IDs, or IDE-specific commands inside `AGENTS.md`, `docs/delivery/*`, or `docs/templates/*`.
3. **Separation Between Drafts and Approved Docs:** keep working drafts in `.dev/docs/` or the harness artifact directory, and local delegation logs in `.dev/logs/` (both Git-ignored via [`.gitignore`](../../.gitignore)); place only user-approved documents under `docs/`.
4. **Standard Shell-Verifiable Commands:** use reproducible CLI commands (`pnpm`, `npx`, `uv`, `git`, `gh`) rather than single-editor UI actions.
5. **Customization and Automation Directories:** `.agents/skills/` hosts the canonical workspace skills (`github-task-planner`, `github-task-runner`); `.claude/skills/` (wrappers pointing to those skills), `.claude/rules/` (per-area pointers to `AGENTS.md`), and `.claude/agents/` (`area-implementer`, `independent-reviewer`) are the Claude Code adapter layer and must not duplicate procedures or rules. A wrapper's `description` must match the canonical one. A wrapper may add a harness term mapping. `.github/` hosts PR/Issue templates, while `.agents/agents/`, `.agents/rules/`, and `.github/workflows/` remain reserved for future human-approved extensions.
