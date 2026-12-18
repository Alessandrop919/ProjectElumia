# TASK-0059: Docs: Canonical Independent Review Rubric (`REVIEW_RUBRIC.md`)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0059`
- **Tracking Issue:** `#95`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Move the fixed reviewer instructions out of the per-spawn prompt into one short, harness-neutral file, so the orchestrator stops re-writing them as output tokens for every review. Create `docs/delivery/REVIEW_RUBRIC.md` with, verbatim in meaning: the audit priority order (bug & boundary -> security & data loss -> concurrency / scale -> missing test on risky logic -> performance -> lean / YAGNI), the "no case, no finding" rule with `file:line`, minimal fix and impact, the `Must fix` / `Should fix` / `Nice to have` grouping, the `shortcut:` rule, the caller-inspection rule, the `supabase/migrations/` checklist pointer, the `Decisions already made` handling, and the closing `Not checked:` line. Source: [github-task-runner](../../../../../.agents/skills/github-task-runner/SKILL.md) section `4. Run Isolated Independent Review`, item 1. Keep it under 40 lines.

## File Scope

- **Files to read before starting:** [github-task-runner SKILL.md](../../../../../.agents/skills/github-task-runner/SKILL.md) section `4`; [AGENTS.md](../../../../../AGENTS.md) section `Documentation & Independent Review`; [docs/INDEX.md](../../../../INDEX.md)
- **Files to create / modify:**
  - Create `docs/delivery/REVIEW_RUBRIC.md`
  - Modify `docs/INDEX.md` (register the new permanent document)
- **Files NOT to touch:** `.agents/skills/**` (the runner switches to the new file in `TASK-0063`), `.claude/**`

## Execution Plan

1. Extract the rubric into `docs/delivery/REVIEW_RUBRIC.md` with no proprietary tool or model names (Portability Principle 2 in [AGENT_TOOLING.md](../../../../operations/AGENT_TOOLING.md)).
2. Add one row to `docs/INDEX.md`.

## Verification and Test Plan

- **Commands to run:** no automated docs suite is configured; verify every relative link resolves (`git ls-files` on each target) and that `grep -n "invoke_subagent\|Agent tool\|opus\|sonnet\|haiku" docs/delivery/REVIEW_RUBRIC.md` returns nothing.
- **Expected verification outcomes:** every rule in runner section `4`, item 1 is present in the new file; nothing new is added.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a rule lost in extraction weakens reviews; the reviewer of this task must diff the rule list against the runner.
- **Rollback strategy:** delete the new file and the INDEX row.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (no blocking findings; one Nice to have: the intro states the orchestrator points reviewers to this file, which becomes true with TASK-0063).
