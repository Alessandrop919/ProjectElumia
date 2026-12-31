# Agent Tooling and Portability (`AGENT_TOOLING.md`)

This document describes the tools specific to the current agentic environment and their mapping to other harnesses. Model tiering and delegation traceability rules live in [MODEL_ROUTING.md](MODEL_ROUTING.md); concrete model mappings live in [harness/antigravity.md](harness/antigravity.md) and [harness/claude-code.md](harness/claude-code.md). All remaining governance ([AGENTS.md](../../AGENTS.md), [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md), templates, and checklists) stays neutral with respect to providers, models, and proprietary tools.

## Current Context and Portability Goal

- **Current environment:** developed in parallel in **Antigravity** (Google models) and **Claude Code**; neither is the primary harness, and both follow the same repository governance.
- **Portability horizon:** structured so the project can add or switch to another harness such as **Codex** without rewriting repository governance.

## Installed EGM Plugin

The **Elephant-Goldfish Model (`egm`)** plugin (`Apache-2.0`, `https://github.com/google/elephant-goldfish-model`) is installed per harness:
- **Elephant (full context):** primary agent retaining working memory, gathering requirements, drafting documents, and applying code changes.
- **Goldfish (clean context):** independent subagents operating with zero parent conversation history to surface omissions, implicit assumptions, inconsistencies, and unmitigated risks.
- **Reference & harness details:** load [EGM_REFERENCE.md](EGM_REFERENCE.md) on demand for the skill catalog, invocation modes, review rubrics, and persona mappings (Phases 1–2 and `egm-bootstrap` / `egm-drift-report`); see [harness/antigravity.md](harness/antigravity.md) and [harness/claude-code.md](harness/claude-code.md) for installed versions, paths, and verified limits.

## Subagent Usage Rules

1. **Context Isolation (Goldfish Isolation):** every review subagent must start in a fresh context without parent conversation history. If the active harness cannot spawn isolated subagents, stop and report that limitation rather than simulating a Goldfish review in the main context.
2. **Clear, Verifiable Scope:** every subagent prompt must state the goal, target files/directories, non-negotiable constraints, and expected output format.
3. **Parallelism Caps and Broad-Scope Gates:** before launching wide fan-outs (e.g., `egm-bootstrap` exceeding 15 subdirectories or more than 5 parallel workers/scouts), obtain explicit user confirmation.
4. **Nesting Support:** where the harness does not let coordination workers spawn children, the Elephant launches reviewers and scouts directly; otherwise workers may spawn children within runtime limits (see `harness/` files).
5. **Host Instruction File Exposure:** Antigravity and Codex automatically inject `AGENTS.md` into isolated subagent contexts; keep [AGENTS.md](../../AGENTS.md) limited to stable governance rules — never product assumptions or architectural proposals.
6. **Model Tiering & Traceability:** select capability tiers, pass an explicit model, and emit the verification footer per [MODEL_ROUTING.md](MODEL_ROUTING.md) and the active `harness/` file.

## GitHub Delivery Mirror & Workspace Task Skills

Task planning and execution use GitHub CLI (`gh`, scopes `repo`, `workflow`, `project`) and the **ProjectElumia Delivery** Project v2 board (`Project #1`, owner `Alessandrop919`, `https://github.com/users/Alessandrop919/projects/1`, node ID `PVT_kwHOBdqvi84Bt-ji`, `Status` field ID `PVTSSF_lAHOBdqvi84Bt-jizhsFRrE`). Issue forms live in [`.github/ISSUE_TEMPLATE/user_story.yml`](../../.github/ISSUE_TEMPLATE/user_story.yml) and [`.github/ISSUE_TEMPLATE/task.yml`](../../.github/ISSUE_TEMPLATE/task.yml).

Workspace skills in `.agents/skills/` omit `disable-model-invocation` for progressive disclosure and own operational procedures, labels, and status transitions:
- [`github-task-planner`](../../.agents/skills/github-task-planner/SKILL.md) — decomposes approved stories/prompts into `docs/delivery/tasks/`, GitHub Issues, native sub-issues, and Project `#1` items.
- [`github-task-runner`](../../.agents/skills/github-task-runner/SKILL.md) — schedules `Ready` waves, runs isolated implementer + reviewer subagents, posts Issue handoff comments, moves cards to `In Review`, and merges qualifying PRs autonomously.

## Portability Principles Across Antigravity, Claude Code, and Codex

1. **Single Rule Source in `AGENTS.md`:** keep project rules in [AGENTS.md](../../AGENTS.md) and area `AGENTS.md` files. **Claude Code** reads `AGENTS.md` only when no `CLAUDE.md` exists; if `CLAUDE.md` is ever added, it must only point to `AGENTS.md`.
2. **No Proprietary Tool Names in Governance Docs:** never mention `invoke_subagent`, `Agent`, `spawn_agent`, concrete model IDs, or IDE-specific commands inside `AGENTS.md`, `docs/delivery/*`, or `docs/templates/*`; use the canonical neutral vocabulary instead: `orchestrator`, `isolated subagent`, `Area Implementer`, `Independent Reviewer`, and abstract tiers `Economy` / `Standard` / `Deep` ([MODEL_ROUTING.md](MODEL_ROUTING.md)).
3. **Separation Between Drafts and Approved Docs:** keep working drafts in `.dev/docs/` or the harness artifact directory, and local delegation logs in `.dev/logs/` (both Git-ignored via [`.gitignore`](../../.gitignore)); place only user-approved documents under `docs/`.
4. **Standard Shell-Verifiable Commands:** use reproducible CLI commands (`pnpm`, `npx`, `uv`, `git`, `gh`) rather than single-editor UI actions.
5. **Customization and Automation Directories:** `.agents/skills/` hosts the canonical workspace skills (`github-task-planner`, `github-task-runner`); harness adapter layers (e.g., `.claude/`, see [harness/claude-code.md](harness/claude-code.md#adapter-layer)) must not duplicate procedures or rules. `.github/` hosts PR/Issue templates and, in `.github/workflows/`, the human-approved workflows: PR CI ([`ci.yml`](../../.github/workflows/ci.yml)) and the post-merge `task-sync sweep` ([`post-merge-sweep.yml`](../../.github/workflows/post-merge-sweep.yml), uses the repository secret `TASK_SYNC_TOKEN`); further workflows need human approval. `.agents/agents/` and `.agents/rules/` remain reserved for future human-approved extensions.
