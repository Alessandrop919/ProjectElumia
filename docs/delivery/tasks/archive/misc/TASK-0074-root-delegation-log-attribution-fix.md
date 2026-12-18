# TASK-0074: Root: Fix Missing Agent Type and Model in the Delegation Log

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0074`
- **Tracking Issue:** `#110`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none` (requires `scripts/agent-audit/hook-subagent-stop-log.mjs` from `TASK-0062`, PR #101)

## Technical Objective

`.dev/logs/delegations.md` contains rows with an empty `agent type` and `model=unknown | source=UNAVAILABLE` (three in session `5eced8c8`), so traceability footers fall back to `UNAVAILABLE` (agent setup audit, `2026-12-18`, item 11). Find why the `SubagentStop` hook cannot attribute those subagents and fix it, keeping the hook's guarantees (metadata only, always exits 0, upsert by agent ID).

## File Scope

- **Files to read before starting:** `scripts/agent-audit/hook-subagent-stop-log.mjs`, `scripts/agent-audit/hook-subagent-stop-log.test.mjs`, `scripts/agent-audit/delegation-report.mjs` (shared parser), the affected rows in `.dev/logs/delegations.md` and the matching subagent transcripts under `~/.claude/projects/<project>/5eced8c8*/subagents/` (metadata only)
- **Files to create / modify:**
  - Modify `scripts/agent-audit/hook-subagent-stop-log.mjs` and/or `scripts/agent-audit/delegation-report.mjs` (whichever holds the root cause)
  - Modify `scripts/agent-audit/hook-subagent-stop-log.test.mjs`
- **Files NOT to touch:** `.dev/logs/delegations.md` (never edited by hand), `.claude/settings.json`

## Execution Plan

1. Reproduce: run the hook against the payload/transcript shape of one affected row and confirm the empty fields.
2. Write a failing regression test with a minimal fixture of that shape (no prompt or response content).
3. Fix the root cause in shared code; if the data is genuinely absent from the transcript (e.g. the hook fires before it is flushed), keep `UNAVAILABLE` but record the agent type from the hook payload, and document the limit with a `shortcut:` comment.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/agent-audit/`
- **Expected verification outcomes:** the new test fails before the fix and passes after; existing tests pass; a live `haiku` smoke delegation logs a complete `VERIFIED` row.

## Security and Data Impact

- **Data / Auth / Storage:** none; the hook stays metadata-only.
- **Dependencies introduced:** none.

## Risks and Rollback

- **Known risks:** the root cause may sit in Claude Code's transcript timing, outside the repo; then the fix is partial and the limit is documented.
- **Rollback strategy:** revert the files.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS — two comment-only Should fix items resolved`.
