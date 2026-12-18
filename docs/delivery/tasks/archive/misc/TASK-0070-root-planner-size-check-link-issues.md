# TASK-0070: Root: Task Planner Size Check, Link-only Issue Bodies and PR-based Delivery

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0070`
- **Tracking Issue:** `#107`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0065`, `TASK-0068`

## Technical Objective

Align the canonical planner with the size thresholds (`TASK-0065`) and the delivery policy (`TASK-0068`), and stop duplicating task specs into Issues (agent setup audit, `2026-12-18`, items 7, 9, 10):

1. **Guardrails:** replace guardrails `3` and `4` with the same one-line pointer used in the runner ("Repository gates in `AGENTS.md` apply; Git mutations follow its PR-based delivery rule."); keep `1` and `2`.
2. **§2 Breakdown:** add a `Size` column (`<files> files / ~<lines> lines`) and require the planner to split any task that exceeds a [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) item `11` limit before presenting it.
3. **§3:** each task file records `Size estimate`.
4. **§4 Issue bodies:** Story and Task Issue bodies carry only the canonical file path, parent, dependencies and a one-line summary (matching the slimmed `task.yml`), never Objective, File Scope, Plan or Verification.
5. **§5 Persistence:** after approval, the planner may branch from `origin/main`, commit the planning files and push, per `AGENTS.md`; it does not open a PR (the runner opens it with the first implemented task).

## File Scope

- **Files to read before starting:** `.agents/skills/github-task-planner/SKILL.md`, outputs of `TASK-0065` (DoR `11`, `TASK_TEMPLATE.md`, `task.yml`) and `TASK-0068` (`AGENTS.md` Human Approvals `5`)
- **Files to create / modify:**
  - Modify `.agents/skills/github-task-planner/SKILL.md`
- **Files NOT to touch:** `.claude/skills/github-task-planner/SKILL.md` unless the `description` changes (it should not), the runner skill

## Execution Plan

1. Edit the guardrail block.
2. Edit §2 and §3 for the size column and check.
3. Rewrite the two `gh issue create` body placeholders in §4.
4. Rewrite §5 item `4` for the commit/push rule.

## Verification and Test Plan

- **Commands to run:** no test suite applies; `Test-Path` on every relative link.
- **Expected verification outcomes:** the planner can no longer present a task above the DoR `11` limits; Issue body placeholders contain no spec section names.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** none.

## Risks and Rollback

- **Known risks:** none beyond wording.
- **Rollback strategy:** revert the file.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS — no Must fix or Should fix findings (one nice-to-have wording alignment applied)`.
