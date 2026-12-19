# TASK-0084: Docs: Extract `EGM_REFERENCE.md` from `AGENT_TOOLING.md` & Deduplicate `AGENT_WORKFLOW.md`

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0084`
- **Tracking Issue:** `#126`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `3 files / ~140 lines`

## Technical Objective

Separate on-demand EGM plugin reference material from operational agent tooling rules and deduplicate workflow prose across `AGENT_TOOLING.md` and `AGENT_WORKFLOW.md` (multi-harness audit, `2026-12-19`):

1. **Create `docs/operations/EGM_REFERENCE.md`:**
   - Move the detailed EGM plugin reference out of [AGENT_TOOLING.md](../../../../operations/AGENT_TOOLING.md) (`Available EGM Skills` table, `Explicit Invocation Modes` including Codex/ChatGPT notes, `Mapping Between AGENT_WORKFLOW.md, Native Templates, and EGM Review Rubrics`, and `EGM Agents` persona/Codex filename mapping) into `docs/operations/EGM_REFERENCE.md`, clearly marked as on-demand reference for Phases 1–2 design/review and `egm-bootstrap` / `egm-drift-report` sessions.
2. **Slim `docs/operations/AGENT_TOOLING.md` (~50% reduction):**
   - Keep `Current Context and Portability Goal`, a concise 4-line `Installed EGM Plugin` overview (Elephant vs Goldfish summary + pointer to `docs/operations/EGM_REFERENCE.md` and the two `harness/` files), `Subagent Usage Rules`, `GitHub Delivery Mirror & Workspace Task Skills` (preserving the canonical Project v2 node/field IDs and the `ci.yml` + `post-merge-sweep.yml` workflow list), and `Portability Principles`.
   - In `Portability Principles` item 2 ("No Proprietary Tool Names in Governance Docs"), pair the negative ban with the **positive canonical vocabulary** to use instead: `orchestrator`, `isolated subagent`, `Area Implementer`, `Independent Reviewer`, and abstract tiers `Economy` / `Standard` / `Deep`.
3. **Deduplicate `docs/delivery/AGENT_WORKFLOW.md`:**
   - Keep `Logical Roles`, `Final Authority`, concise `Work Lifecycle` Phases 1–7, `Handoff Rules` (the single canonical definition referenced by subagents and skills), and `Handling Conflicts and Drift`, trimming sentences in Phases 3–7 that merely re-explain `AGENTS.md` package managers or repeat `github-task-planner` / `github-task-runner` mechanics.

## File Scope

- **Files to read before starting:** `docs/operations/AGENT_TOOLING.md`, `docs/delivery/AGENT_WORKFLOW.md`, `.claude/agents/area-implementer.md` (checks the `Handoff Rules` section anchor in `AGENT_WORKFLOW.md`)
- **Files to create / modify:**
  - Create `docs/operations/EGM_REFERENCE.md`
  - Modify `docs/operations/AGENT_TOOLING.md`
  - Modify `docs/delivery/AGENT_WORKFLOW.md`
- **Files NOT to touch:** `docs/operations/MODEL_ROUTING.md` and `docs/operations/harness/*.md` (`TASK-0085`), `.agents/skills/*` (`TASK-0086`), `docs/INDEX.md` (`TASK-0087`)

## Execution Plan

1. Note: if PR `#119` (`docs/agent-tooling-sweep-workflow`) has not merged into `main` yet, verify `AGENT_TOOLING.md` retains the approved `post-merge-sweep.yml` sentence on Principle 5 so nothing regresses.
2. Extract EGM skill/rubric/persona reference sections into `docs/operations/EGM_REFERENCE.md` with valid relative links.
3. Update `docs/operations/AGENT_TOOLING.md` with the concise EGM pointer and positive neutral vocabulary in Portability Principle 2.
4. Tighten `docs/delivery/AGENT_WORKFLOW.md` Phases 3–7 while keeping the exact `## Handoff Rules` heading name referenced by `.claude/agents/area-implementer.md` and `.agents/skills/github-task-runner/SKILL.md`.

## Verification and Test Plan

- **Commands to run:** verify every relative link and `#anchor` across `EGM_REFERENCE.md`, `AGENT_TOOLING.md`, and `AGENT_WORKFLOW.md`; confirm `## Handoff Rules` heading in `AGENT_WORKFLOW.md` and Project `#1` GraphQL IDs in `AGENT_TOOLING.md` are intact.
- **Expected verification outcomes:** `AGENT_TOOLING.md` shrinks by ~45–55%; zero broken links; zero lost rules; `AGENT_WORKFLOW.md` contains zero proprietary tool or model names.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** external references to headings inside `AGENT_TOOLING.md` — grep `AGENT_TOOLING.md#` across the repository before saving to ensure no broken anchors remain.
- **Rollback strategy:** delete `docs/operations/EGM_REFERENCE.md` and revert `AGENT_TOOLING.md` and `AGENT_WORKFLOW.md`.

## Review

- [x] Independent review verdict: `PASS` (0 blocking findings; 1 Nice to have for `TASK-0085` to update `harness/*.md` EGM plugin folder references to `EGM_REFERENCE.md`).
