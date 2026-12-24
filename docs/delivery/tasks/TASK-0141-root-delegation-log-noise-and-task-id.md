# TASK-0141: Root: Remove Noise Rows and Fill the Task ID in the Delegation Log

- **ID:** `TASK-0141`
- **Tracking Issue:** `#221`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~20 lines`

## Technical Objective

In `.dev/logs/delegations.md`, 116 of 201 rows are `unknown` with no matching transcript, and the `Task ID` column is always empty. Both make the log unusable for calibrating tiers per `MODEL_ROUTING.md`:

1. Skip a stop event that has **neither** an `agent_type` **nor** an existing transcript or `.meta.json` file: it is not an attributable delegation.
2. Fill `Task ID` with the first `TASK-NNNN` match in the `.meta.json` `description` field (for example `Implement TASK-0135 targets modal`). Write only the matched ID, never the description.

## File Scope

- **Files to read before starting:** `scripts/agent-audit/hook-subagent-stop-log.mjs`, `scripts/agent-audit/hook-subagent-stop-log.test.mjs`, `scripts/agent-audit/delegation-report.mjs` (lines 50-65 and 655-676)
- **Files to create / modify:** `scripts/agent-audit/hook-subagent-stop-log.mjs`, `scripts/agent-audit/hook-subagent-stop-log.test.mjs`
- **Files NOT to touch:** `scripts/agent-audit/delegation-report.mjs`, existing rows of `.dev/logs/delegations.md`

## Execution Plan

1. Replace the test "marks an unattributable agent type as unknown instead of leaving the cell empty": such an event must now write no row.
2. Keep covered: a typed event with a missing transcript still logs `UNAVAILABLE`; an untyped event with a transcript or a meta file is still logged.
3. Add tests for `Task ID`: a match, no match (empty cell), no meta file, and a description containing other text that must not reach the log.
4. Implement, and replace the `shortcut:` comment about unattributable events with the new rule.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/agent-audit/hook-subagent-stop-log.test.mjs`, `node --test scripts/`.
- **Expected verification outcomes:** all tests pass; the hook still exits `0` with no stdout on every input.

## Security and Data Impact

- **Data / Auth / Storage:** none. The rule that no prompt, response, or description text reaches the log is preserved.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the cause of the untyped events is unconfirmed; the filter relies on two independent signals so that a real delegation is not dropped.
- **Rollback strategy:** revert the commit.

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED — summary of resolved findings]`.
