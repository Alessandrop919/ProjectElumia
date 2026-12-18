# TASK-0069: Root: Task Runner Session Budget, Automatic Commit/Push/PR and Reviewer Reuse

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0069`
- **Tracking Issue:** `#106`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0066`, `TASK-0068`

## Technical Objective

Apply to the canonical runner the delivery policy of `TASK-0068` (decisions D1–D2) and the context budget from the agent setup audit (`2026-12-18`, items 1, 2, 7, 12):

1. **Guardrails:** replace guardrails `1`, `2` and `5` with one line ("Repository gates in `AGENTS.md` apply; Git mutations follow its PR-based delivery rule.") and keep `3`, `4`, `6`. Guardrail `4`: the first review round uses a fresh isolated reviewer; later rounds continue the same reviewer.
2. **§0 Start (new):** fetch and branch from `origin/main` per `AGENTS.md` when not already on a working branch. The runner never runs `task-sync sweep`: decision `D6` (`2026-12-18`) assigns it to a post-merge GitHub Action (a separate task, not yet implemented); until it exists the human runs `node scripts/task-sync.mjs sweep` after merge, and the runner only mentions this in its final report.
3. **§1 Waves:** max 3 tasks per wave (was 5), one per area.
4. **§4 Review rounds 2+:** send only the fix delta and `Decisions already made` to the same reviewer; spawn a new one only if the change scope changed. Max 3 rounds, unchanged.
5. **§5–§6 Delivery and session budget:** after a task's `in-review` sync, commit it alone (`<type>(<area>): <summary> (TASK-NNNN)`) and push; open a draft PR on the first push of the batch using `.github/pull_request_template.md` (one `Closes #N` per task), mark it ready when the batch (one User Story, or at most 4 tasks) is complete. Never merge. One orchestrator session handles at most one User Story, 4 tasks or 2 waves; then it stops and returns the handoff defined in the harness file, instead of starting the next wave. Remove the manual `Derived Tasks` link step (now in `task-sync`).

Update the Claude Code term mapping in the wrapper: reviewer reuse = `SendMessage` to the same `independent-reviewer`; session budget numbers = [harness/claude-code.md](../../../../operations/harness/claude-code.md) `Task Size and Context Budget` (written by `TASK-0072`).

## File Scope

- **Files to read before starting:** `.agents/skills/github-task-runner/SKILL.md`, `.claude/skills/github-task-runner/SKILL.md`, outputs of `TASK-0066` (usage header of `scripts/task-sync.mjs`) and `TASK-0068` (`AGENTS.md` Human Approvals `5`, `AGENT_WORKFLOW.md` Phase 7)
- **Files to create / modify:**
  - Modify `.agents/skills/github-task-runner/SKILL.md`
  - Modify `.claude/skills/github-task-runner/SKILL.md` (term mapping only; `description` stays identical)
- **Files NOT to touch:** `.agents/skills/github-task-planner/SKILL.md` (`TASK-0070`), `.claude/agents/*.md` (subagents still never commit or push), `.claude/settings.json`

## Execution Plan

1. Rewrite the guardrail block and add §0.
2. Edit §1 and §4.
3. Rewrite §5–§6 with the commit/push/PR flow and the session budget stop.
4. Update the wrapper term mapping; keep the skill harness-neutral (no tool or model names in the canonical file).

## Verification and Test Plan

- **Commands to run:** no test suite applies; `Test-Path` on every relative link; `rg -n "git commit|git push|gh pr" .agents/skills/github-task-runner/SKILL.md` to check each Git action matches `AGENTS.md`.
- **Expected verification outcomes:** no guardrail lost except the three deduplicated ones; merge never appears as an agent action; the canonical runner does not grow more than ~10% over its current size.

## Security and Data Impact

- **Data / Auth / Storage:** none; Git rights as granted by `TASK-0068`, merge stays human.
- **Dependencies introduced:** none.

## Risks and Rollback

- **Known risks:** reviewer reuse leaks author context only if the orchestrator pastes it; the prompt carries the fix delta and decisions only.
- **Rollback strategy:** revert the two files.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS — no Must fix or Should fix findings; nice-to-have: harness section `Task Size and Context Budget` lands with TASK-0072`.
