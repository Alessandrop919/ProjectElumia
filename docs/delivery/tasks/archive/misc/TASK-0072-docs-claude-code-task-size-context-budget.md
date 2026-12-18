# TASK-0072: Docs: "Task Size and Context Budget" in the Claude Code Harness File

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0072`
- **Tracking Issue:** `#111`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0067`, `TASK-0069`, `TASK-0071`

## Technical Objective

Give Claude Code sessions concrete context limits and document the new mechanisms in [harness/claude-code.md](../../../../operations/harness/claude-code.md) (agent setup audit, `2026-12-18`, items 1, 4, 6, 12; audit section 4):

1. **New section `Task Size and Context Budget`**, merging the current `Delegation Threshold` section into it:
   - **Size thresholds:** one line pointing to [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) item `11` (no copy).
   - **Delegation limits:** depth 1 (orchestrator -> subagent; only EGM coordination workers spawn children); wave max 3, one per area; review max 3 rounds, round 2+ continues the same `independent-reviewer` via `SendMessage` with only the fix delta; never delegate work under ~5 tool calls (keep the measured 34,010 / 47,723 startup figures).
   - **Session budget:** one orchestrator chat handles at most one User Story, 4 tasks or 2 waves; at that point, or past ~60% of the context window (~120k tokens), the orchestrator finishes the current task's delivery (commit, push, PR per `AGENTS.md`), then stops and proposes a new chat with the handoff below, or `/compact` when the next step needs unsaved state.
   - **Proactive isolation triggers** (propose, do not ask whether to propose): ≥2 independent `Ready` tasks in different areas -> one session each; exploration over 10 files or 3 searches -> read-only `Explore` subagent at Economy; refactor/rename over 5 files -> stop and re-plan; full-suite loop over 3 runs -> Economy check-runner subagent; task reaches `In Review` and the next is independent -> new chat; 2 failed fix attempts -> stop and report.
   - **Handoff micro-template** (max ~15 lines: branch @ hash and tree state, task and status, PR link, approved gates, objective, read-only paths, done-when, stop-if).
2. **Subagents table:** Economy row = lookups and check runs; single-file mechanical edits are done inline (matches `TASK-0071`).
3. **Project Agents:** document the `PreToolUse` `Agent` hook from `TASK-0067` (what it denies, `fork` exemption, fail-open on unreadable payload) next to the reviewer hook paragraph.
4. **Git permissions note:** the PR-based delivery rule in `AGENTS.md` is fully automatic only after the user removes `git commit`, `git push`, `gh pr create` and `git switch -c` from the `ask` list in `.claude/settings.json`; agents never edit those rules. `deny` rules (force-push, `--no-verify`, `core.hooksPath`) and `ask` on merge/reset/rebase stay.

## File Scope

- **Files to read before starting:** `docs/operations/harness/claude-code.md`; `scripts/agent-audit/hook-agent-require-model.mjs` header (`TASK-0067`); `.agents/skills/github-task-runner/SKILL.md` §4–§6 (`TASK-0069`)
- **Files to create / modify:**
  - Modify `docs/operations/harness/claude-code.md`
- **Files NOT to touch:** `docs/operations/MODEL_ROUTING.md`, `docs/operations/harness/antigravity.md`, `.claude/settings.json`

## Execution Plan

1. Write the new section, replacing `Delegation Threshold` (update any anchor that links to it: `rg -n "delegation-threshold" .`).
2. Edit the Economy row of the Subagents table.
3. Add the `Agent` hook paragraph and the Git permissions note under `Project Agents`.

## Verification and Test Plan

- **Commands to run:** no test suite applies; `Test-Path` on every relative link; `rg -n "delegation-threshold|Delegation Threshold" .` returns no stale reference.
- **Expected verification outcomes:** numbers match the runner and DoR; no rule is restated from `MODEL_ROUTING.md` or `AGENTS.md`, only pointed to.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** none.

## Risks and Rollback

- **Known risks:** the ~120k token figure is an estimate; it is stated as one.
- **Rollback strategy:** revert the file.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS — no Must fix or Should fix findings`.
