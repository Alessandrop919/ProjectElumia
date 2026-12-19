# EGM Plugin Reference (`EGM_REFERENCE.md`)

On-demand reference for the **Elephant-Goldfish Model (`egm`)** plugin (`Apache-2.0`, `https://github.com/google/elephant-goldfish-model`), used primarily during **Phases 1–2** (product concept, technical design, and design review in [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md)) and **`egm-bootstrap` / `egm-drift-report`** sessions. Operational subagent rules and cross-harness portability principles remain in [AGENT_TOOLING.md](AGENT_TOOLING.md); harness-specific versions, install locations, invocation syntax, and verified behaviour live in [harness/antigravity.md](harness/antigravity.md) and [harness/claude-code.md](harness/claude-code.md).

The `skills/`, `agents/`, and `resources/` folders named below are relative to the plugin root in each harness.

## Available EGM Skills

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

### Explicit Invocation Modes

1. **Antigravity and Claude Code:** see the `EGM Plugin` section of each `harness/` file (slash syntax `/egm:egm-<name>` or reading `SKILL.md` directly).
2. **Codex:** select the target skill through the *skill picker*.
3. **ChatGPT workspace:** invoke workspace-imported skills via `@egm`.

## Mapping Between `AGENT_WORKFLOW.md`, Native Templates, and EGM Review Rubrics

There is no static `DESIGN_TEMPLATE.md` in `docs/templates/` because EGM skills provide native templates: `egm-brainstorm` uses its inline `concepts_brief.md` template, and `egm-draft` uses `skills/egm-draft/references/design_doc.md` (without evaluating against `zoom-out-standard.md` during initial drafting).

The five files under the plugin's `resources/document_standards/` are **review rubrics** (not authoring templates) consumed by `egm-review` and `egm-review-loop`:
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

## EGM Agents

The 8 Goldfish review personas (`egm-zoom-out`, `egm-comprehension`, `egm-design`, `egm-codebase-details`, `egm-implementation-readiness`, `egm-inventive-catalyst`, `egm-structural`, `egm-style`) and 2 coordination workers (`egm-bootstrap-orchestrator`, `egm-synthesizer`) are registered directly by the EGM plugin. Harness-specific limits and verified behaviour (including what each harness injects into reviewer contexts) live in the `EGM Plugin` sections of [harness/antigravity.md](harness/antigravity.md) and [harness/claude-code.md](harness/claude-code.md).

- **Codex persona filename mapping (`egm-design` -> `agents/design_critic.md`):** in harnesses without named persona registration (such as **Codex**), generic subagents read Markdown files in `agents/` directly. While all other personas strip `egm-` directly, `egm-design` maps to **`agents/design_critic.md`** (not `agents/design.md`, per `docs/codex.md` in the EGM plugin).
