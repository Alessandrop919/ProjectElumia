# TASK-0064: Docs: Update the Current Harness in `AGENT_TOOLING.md`

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0064`
- **Tracking Issue:** `#100`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Draft` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

[AGENT_TOOLING.md](../../operations/AGENT_TOOLING.md) section `Current Context and Portability Goal` still says the project is developed in Antigravity, while delivery now also runs in Claude Code. Update that section to the user's answer. **Open question for the user (blocks `Ready`):** is Claude Code now the primary harness, or do Antigravity and Claude Code run in parallel?

## File Scope

- **Files to read before starting:** [AGENT_TOOLING.md](../../operations/AGENT_TOOLING.md) section `Current Context and Portability Goal`
- **Files to create / modify:**
  - Modify `docs/operations/AGENT_TOOLING.md` (that section only)
- **Files NOT to touch:** `docs/operations/harness/**`, `AGENTS.md`

## Execution Plan

1. Rewrite the two bullets of the section to the confirmed harness setup.

## Verification and Test Plan

- **Commands to run:** no docs suite configured; `git diff docs/operations/AGENT_TOOLING.md` touches only that section.
- **Expected verification outcomes:** the section matches the user's answer; no other line changed.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none.
- **Rollback strategy:** revert the file.

## Operational Checklist (DoR / DoD)

- [ ] Satisfies [DEFINITION_OF_READY.md](../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../AGENTS.md)).
- [ ] Satisfies [DEFINITION_OF_DONE.md](../DEFINITION_OF_DONE.md) upon completion.
- [ ] Independent review verdict: `[PASS | BLOCKED — summary of resolved findings]`.
