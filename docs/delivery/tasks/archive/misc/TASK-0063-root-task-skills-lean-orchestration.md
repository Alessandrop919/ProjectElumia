# TASK-0063: Root: Lean Orchestration in the Task Runner and Planner Skills

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0063`
- **Tracking Issue:** `#99`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0058`, `TASK-0059`, `TASK-0061`, `TASK-0062`

## Technical Objective

Apply the remaining orchestration changes in the canonical skills and the Claude adapter, so a task run costs fewer tool calls and tokens and stops producing false failures:

1. **One implementer per area per wave:** in runner section `1`, parallel waves are allowed only across different areas, because whole-project checks (`npx tsc --noEmit`, `npx jest`, `uv run pytest`) see other implementers' half-finished edits in the shared working tree.
2. **Economy tasks inline:** single-file mechanical tasks (Economy tier, e.g. README/INDEX sync tasks) are implemented by the orchestrator itself, not by a spawned implementer; the isolated independent review still runs.
3. **`task-sync`:** replace every manual status/label/Project command block in both skills with `node scripts/task-sync.mjs ...` (from `TASK-0058`), including the archive step in runner section `6`.
4. **Rubric by reference:** replace the inline rubric in runner section `4`, item 1 with a pointer to [REVIEW_RUBRIC.md](../../../REVIEW_RUBRIC.md) (from `TASK-0059`); the reviewer prompt then carries only task path, changed-file list, check output summary and `Decisions already made`.
5. **No pasted diff:** the reviewer inspects Git itself (`TASK-0061`); update the Claude Code term mapping in the wrapper.
6. **Traceability from the log:** guardrail `6` reads the footer data from `.dev/logs/delegations.md` once per wave where the harness writes it (`TASK-0062`), instead of reading each transcript.
7. **Implementer handoff:** `.claude/agents/area-implementer.md` points to the `Handoff Rules` section of [AGENT_WORKFLOW.md](../../../AGENT_WORKFLOW.md) only, not the whole file.

## File Scope

- **Files to read before starting:** `.agents/skills/github-task-runner/SKILL.md`, `.agents/skills/github-task-planner/SKILL.md`, `.claude/skills/github-task-runner/SKILL.md`, `.claude/agents/area-implementer.md`; outputs of `TASK-0058`, `TASK-0059`, `TASK-0061`, `TASK-0062`; [harness/claude-code.md](../../../../operations/harness/claude-code.md) sections `Delegation Threshold` and `Adapter Layer`
- **Files to create / modify:**
  - Modify `.agents/skills/github-task-runner/SKILL.md`
  - Modify `.agents/skills/github-task-planner/SKILL.md`
  - Modify `.claude/skills/github-task-runner/SKILL.md` (term mapping only)
  - Modify `.claude/agents/area-implementer.md`
- **Files NOT to touch:** `AGENTS.md`, `docs/delivery/AGENT_WORKFLOW.md`, `docs/delivery/DEFINITION_OF_*.md`

## Execution Plan

1. Edit the runner sections `1`, `2`, `3`, `4`, `5`, `6` and guardrail `6`; edit planner section `4` to use `task-sync` for status setting (Issue creation and sub-issue linking stay as they are).
2. Keep skills harness-neutral (no `Agent` tool or model names); keep the wrapper `description` identical to the canonical one.
3. Target: runner `SKILL.md` at least 30% smaller than today's 12,512 bytes with no lost guardrail.

## Verification and Test Plan

- **Commands to run:** `wc -c .agents/skills/github-task-runner/SKILL.md`; check every relative link resolves; `grep -n "gh project item-edit\|gh issue edit" .agents/skills/` returns only planner Issue-creation lines; one dry run of the runner on an already `Done` task with `task-sync --dry-run`.
- **Expected verification outcomes:** all six original guardrails still present; no manual status command blocks remain.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a guardrail dropped while shortening; the reviewer must compare guardrail lists before and after.
- **Rollback strategy:** revert the four files.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS — 1 Should fix (Tracking Issue backtick format in planner step 5.1) and 1 Nice to have (footer scope) resolved`.
