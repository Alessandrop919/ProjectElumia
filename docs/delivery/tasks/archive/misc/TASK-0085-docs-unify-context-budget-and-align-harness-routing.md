# TASK-0085: Docs: Unify Context Budget in `MODEL_ROUTING.md` & Align `claude-code.md` / `antigravity.md`

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0085`
- **Tracking Issue:** `#127`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `TASK-0078, TASK-0079, TASK-0080, TASK-0081`
- **Size estimate:** `3 files / ~160 lines`

## Technical Objective

Align model tiering, context budgets, active hooks, and reviewer protocols across `MODEL_ROUTING.md`, `harness/claude-code.md`, and `harness/antigravity.md` (multi-harness audit, `2026-12-19`):

1. **`docs/operations/MODEL_ROUTING.md`:**
   - Move the harness-neutral `Task Size and Context Budget` rules out of `claude-code.md` into `MODEL_ROUTING.md` (pointer to [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) item `11`; delegation depth 1, wave max 3 across distinct areas, review max 3 rounds reusing the reviewer on round 2+, no delegation below ~5 tool calls except mandatory independent review; session cap of 1 User Story, 4 tasks, or 2 waves; proactive isolation triggers; compact 15-line handoff micro-template), keeping zero concrete model IDs or proprietary tool names.
   - Make Rule 7 (`Delegation traceability`) unambiguous: subagents **never** emit traceability footers; only the orchestrator emits verified delegation footers (`[agent=... | model=... | source=... | task=...]`) in Issue handoff comments and wave completion reports when delegations occurred.
   - Drop the stale link to `#delegation-audit-hooks-proposal--not-active`.
2. **`docs/operations/harness/claude-code.md`:**
   - Align **Phase 3** in `Primary Session` to `Sonnet 5.5` / `medium` *(or `Opus 5.5` / `medium` only when architectural choices remain open)*, matching `MODEL_ROUTING.md` (`Standard–High`).
   - Update `Project Agents` and `Adapter Layer` to reflect `TASK-0078` (`independent-reviewer` default `sonnet`, automatic PR Git permissions in `.claude/settings.json`, `.claude/rules/api-client.md`), `TASK-0079` (`effort` enforcement + `ask` gate on `opus`/`high` in `hook-agent-require-model.mjs`), and `TASK-0080` (`hook-implementer-scope-guard.mjs` on `area-implementer`).
   - Replace the duplicated `Task Size and Context Budget` rules with a concise reference to `MODEL_ROUTING.md` plus Claude-specific numbers only (~60% / ~120k context estimate and measured 34,010 / 47,723 subagent startup figures).
3. **`docs/operations/harness/antigravity.md`:**
   - Update UI and `invoke_subagent` model names to match the current Antigravity runtime (`Gemini Carbon (Medium/High)`, `Gemini Neon (High/Medium)`, `Orchestrator (Neon/Carbon)`), and explicitly clarify `Mandatory Deep` subagent routing (when the parent runs `Neon` in Phases 4–6, use `Gemini Carbon (Medium)` if authorized/available or switch/escalate rather than assuming `pro` = `Carbon`, noting `pro` resolves to `Hydrogen (XHigh)`).
   - Add the trailing `Harness` column to the `On-Demand Delegation Report Format` table so it matches `scripts/agent-audit/delegation-report.mjs`.
   - Document the **Antigravity Subagent Roles & Context Budget** (`self` vs read-only diff inspection protocol for `Independent Reviewer` without mutating files, since `research` has no shell for `git diff`).
   - Replace the 45-line `Delegation Audit Hooks (Proposal — NOT Active)` section with concise documentation of the active `.agents/hooks.json` hooks activated in `TASK-0081`, and note EGM `0.2.0` parity target alongside `0.1.1` limitations.

## File Scope

- **Files to read before starting:** `docs/operations/MODEL_ROUTING.md`, `docs/operations/harness/claude-code.md`, `docs/operations/harness/antigravity.md`, `.agents/hooks.json` (created by `TASK-0081`)
- **Files to create / modify:**
  - Modify `docs/operations/MODEL_ROUTING.md`
  - Modify `docs/operations/harness/claude-code.md`
  - Modify `docs/operations/harness/antigravity.md`
- **Files NOT to touch:** `docs/operations/AGENT_TOOLING.md` (`TASK-0084`), `.agents/skills/*` (`TASK-0086`), `docs/INDEX.md` (`TASK-0087`)

## Execution Plan

1. Add `Task Size and Context Budget` and clarify Rule 7 traceability in `MODEL_ROUTING.md`.
2. Update `harness/claude-code.md` (Phase 3 tier, updated hooks/permissions/defaults, deduplicated context budget).
3. Update `harness/antigravity.md` (current model names, Mandatory Deep note, 12-column report header, reviewer protocol & context budget, active `.agents/hooks.json` summary).
4. Verify all cross-file links, `#anchors`, and Portability Rule 6 (zero concrete model IDs in `MODEL_ROUTING.md`).

## Verification and Test Plan

- **Commands to run:** check all relative links and heading anchors across `docs/operations/` and `.claude/skills/github-task-runner/SKILL.md` (ensure `#task-size-and-context-budget` or any anchor referenced elsewhere still resolves or is preserved); grep `MODEL_ROUTING.md` to confirm zero concrete model names (`opus`, `sonnet`, `haiku`, `gemini`, `flash`, `carbon`, `neon`).
- **Expected verification outcomes:** zero broken links or anchors, zero Portability Rule 6 violations, symmetric context budget and active hook docs across both harnesses.

## Security and Data Impact

- **Data / Auth / Storage:** none; strengthens Mandatory Deep review clarity in Antigravity.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** `.claude/skills/github-task-runner/SKILL.md` references `Task Size and Context Budget` in `docs/operations/harness/claude-code.md` — keep that exact section heading in `claude-code.md` (with its Claude-specific numbers + link to `MODEL_ROUTING.md`) so existing references stay valid before and after `TASK-0086`.
- **Rollback strategy:** revert the three files.

## Review

- [x] Independent review verdict: `PASS` (0 findings; 169 cross-file relative links and anchors verified, 0 Portability Rule 6 violations).
