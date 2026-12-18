# TASK-0062: Root: `SubagentStop` Hook That Records Delegation Model, Tokens and Duration

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0062`
- **Tracking Issue:** `#98`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0061`
- **Human approval:** new hook approved by the user on `2026-12-18` (AGENTS.md Human Approvals, item 3).

## Technical Objective

MODEL_ROUTING Rule 7 makes the orchestrator read each subagent transcript (through `delegation-report.mjs`) to fill the traceability footer, which spends main-context tokens after every delegation. Add a project `SubagentStop` hook that, when a subagent ends, extracts metadata only (agent type, observed `message.model`, tokens in/cache/out, duration) from that subagent's transcript and appends one row to the Git-ignored `.dev/logs/delegations.md`. The orchestrator then reads the last rows once per wave. Reuse the parsing in `scripts/agent-audit/delegation-report.mjs` instead of duplicating it.

## File Scope

- **Files to read before starting:** `.claude/settings.json`; `scripts/agent-audit/delegation-report.mjs` (Claude transcript parsing, `--claude-dir`); `scripts/agent-audit/hook-stop-report.mjs` (fail-safe pattern); [MODEL_ROUTING.md](../../../../operations/MODEL_ROUTING.md) Rule 7; [harness/claude-code.md](../../../../operations/harness/claude-code.md) section `Model Precedence and Traceability`; Claude Code hooks docs for the `SubagentStop` input fields (https://code.claude.com/docs/en/hooks) — verify field names there
- **Files to create / modify:**
  - Modify `.claude/settings.json` (add `hooks.SubagentStop`; keep every existing `deny`/`ask` entry)
  - Create `scripts/agent-audit/hook-subagent-stop-log.mjs`
  - Create `scripts/agent-audit/hook-subagent-stop-log.test.mjs`
  - Modify `scripts/agent-audit/delegation-report.mjs` only to export the transcript parser if it is not exported yet
  - Modify `docs/operations/harness/claude-code.md` (section `Model Precedence and Traceability`: log is written by the hook)
  - Modify `docs/operations/MODEL_ROUTING.md` Rule 7 (harness-neutral wording: "where the harness writes the delegation log automatically, read it instead of the transcript")
- **Files NOT to touch:** `.agents/skills/**` (`TASK-0063`), `.claude/agents/**`

## Execution Plan

1. Tests first with a fixture transcript (two assistant messages, one model): row has the observed model and summed tokens; missing or unreadable transcript writes `model=unknown | source=UNAVAILABLE`; never writes message content.
2. Implement fail-safe (catch everything, exit 0, never block the stop); create `.dev/logs/` and the table header if missing.
3. Wire the hook in `.claude/settings.json` and update the two docs.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/agent-audit/hook-subagent-stop-log.test.mjs`; `node -e "JSON.parse(require('fs').readFileSync('.claude/settings.json','utf8'))"`; one smoke run launching a `haiku` subagent and checking the new row.
- **Expected verification outcomes:** tests fail if prompt or response text reaches the log or if a missing transcript is reported as `VERIFIED`.

## Security and Data Impact

- **Data / Auth / Storage:** reads local transcripts (which can contain secrets) and must write metadata only; log stays Git-ignored.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** transcript format changes between Claude Code versions; hook latency on every subagent stop.
- **Rollback strategy:** remove the `hooks` block from `.claude/settings.json`; revert the docs; delete the new scripts.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` after 3 rounds (`opus`). Resolved: missing `docs/INDEX.md` row; live smoke findings (duplicate rows per stop -> upsert by agent ID; inherited parent timestamp -> start from first `user` entry in the shared parser); dynamic import, `wx` header, stderr without message text; `antigravity.md` `--out` no longer targets `delegations.md`. Scope extensions approved by the orchestrator: `docs/INDEX.md`, `docs/operations/harness/antigravity.md`, `parseClaudeSubagent` start-time fix. Non-blocking nits left: symlink CLI guard, multi-model cell format, parser `err.message` on stderr.
