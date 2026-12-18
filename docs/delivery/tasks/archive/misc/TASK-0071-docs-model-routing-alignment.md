# TASK-0071: Docs: Align `MODEL_ROUTING.md` (Economy Inline, Narrower Mandatory Deep, No Empty Table)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0071`
- **Tracking Issue:** `#108`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Remove the contradictions and dead weight found in [MODEL_ROUTING.md](../../../../operations/MODEL_ROUTING.md) (agent setup audit, `2026-12-18`, items 6, 12, 13). Single-file mechanical edit: Economy tier, implemented inline by the orchestrator.

1. **Economy role:** in `Tier Criteria`, single-file mechanical edits are done inline by the orchestrator, not by a spawned implementer; Economy subagents are used only for lookups, directory scouting and check runs that report verbatim (matches runner §3).
2. **Mandatory Deep (decision D4, user, `2026-12-18`):** replace "API trust boundaries" with "API authentication, authorization and validation of user-owned data"; replace "dependency manifests and lockfiles" with "adding or upgrading dependencies". Other entries unchanged.
3. **Reviewer:** state that Standard-tier changes are reviewed at Standard (Reviewer floor already allows it); `Deep` review is for Deep and Mandatory Deep changes only.
4. **Model Routing section:** delete the empty `TBD` table; keep the calibration note as a short paragraph and drop its link to the inactive Antigravity hook proposal if that section no longer exists.

## File Scope

- **Files to read before starting:** `docs/operations/MODEL_ROUTING.md`; `.agents/skills/github-task-runner/SKILL.md` §3 (Economy inline wording to match)
- **Files to create / modify:**
  - Modify `docs/operations/MODEL_ROUTING.md`
- **Files NOT to touch:** `docs/operations/harness/*.md` (Claude Code mapping is `TASK-0072`)

## Execution Plan

1. Edit the Economy row.
2. Edit the Mandatory Deep sentence and add the reviewer sentence.
3. Replace the `Model Routing` section with the calibration paragraph.

## Verification and Test Plan

- **Commands to run:** no test suite applies; `Test-Path` on every relative link and anchor target.
- **Expected verification outcomes:** no concrete model IDs added (Rule 6); no `TBD` left; Economy wording matches runner §3.

## Security and Data Impact

- **Data / Auth / Storage:** none; RLS, RBAC, Auth/Storage, secrets and CI with secrets stay Mandatory Deep.
- **Dependencies introduced:** none.

## Risks and Rollback

- **Known risks:** fewer changes are reviewed on `Deep`; accepted by decision D4.
- **Rollback strategy:** revert the file.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS — no Must fix or Should fix findings`.
