# TASK-0067: Root: `PreToolUse` Hook That Blocks Subagent Delegations Without an Explicit Model

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0067`
- **Tracking Issue:** `#104`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none` (the `SubagentStop` block in `.claude/settings.json` comes from `TASK-0062`, PR #101)

## Technical Objective

Enforce [MODEL_ROUTING.md](../../../../operations/MODEL_ROUTING.md) Rule 8 mechanically in Claude Code: 8 `independent-reviewer` launches ran without `model` in two days (agent setup audit, `2026-12-18`, item 4).

1. New `scripts/agent-audit/hook-agent-require-model.mjs`: reads the Claude Code `PreToolUse` payload from stdin; when `tool_name` is `Agent` and `tool_input.model` is missing or blank, it denies with a `hookSpecificOutput` `permissionDecision: "deny"` and a reason that names Rule 8 and `docs/operations/harness/claude-code.md`, so the caller retries with a model. Exempt `subagent_type: "fork"` (it ignores `model` by design). Any other tool, or a present model, is allowed silently. An unreadable payload is allowed with a warning on stderr (fail-open, so a hook bug never blocks all delegation). Metadata only: never log prompts.
2. Register it in `.claude/settings.json` as a `PreToolUse` hook with matcher `Agent`, next to the existing `SubagentStop` block. Add only the hook; do not touch `permissions`.

The Antigravity helper `hook-pre-invoke-subagent.mjs` stays as is (different payload and output contract).

## File Scope

- **Files to read before starting:** `.claude/settings.json`, `scripts/agent-audit/hook-reviewer-readonly-bash.mjs` and its test (existing pattern for a Claude Code `PreToolUse` hook), Claude Code hooks documentation for the `PreToolUse` input and decision schema (`https://code.claude.com/docs/en/hooks`)
- **Files to create / modify:**
  - Create `scripts/agent-audit/hook-agent-require-model.mjs`
  - Create `scripts/agent-audit/hook-agent-require-model.test.mjs`
  - Modify `.claude/settings.json` (hooks only)
- **Files NOT to touch:** `.claude/settings.json` `permissions`, `scripts/agent-audit/hook-pre-invoke-subagent.mjs`, `docs/operations/harness/claude-code.md` (documented by `TASK-0072`)

## Execution Plan

1. Write failing tests: missing model denied; blank model denied; `fork` without model allowed; model present allowed; non-`Agent` tool allowed; malformed JSON allowed with stderr warning.
2. Implement the hook with Node built-ins only, mirroring the reviewer hook's structure.
3. Register it in `settings.json`; run a live smoke test: one `Agent` call without `model` is denied, the retry with `model` runs.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/agent-audit/hook-agent-require-model.test.mjs`; `node -e "JSON.parse(require('fs').readFileSync('.claude/settings.json','utf8'))"`; the live smoke test above (report it as not run if the workspace is untrusted).
- **Expected verification outcomes:** all cases pass; `settings.json` parses; the smoke test shows one denial and one success.

## Security and Data Impact

- **Data / Auth / Storage:** none; adds a stricter control, weakens nothing.
- **Dependencies introduced:** none.

## Risks and Rollback

- **Known risks:** EGM coordinators that spawn reviewers without a model get denied and must retry with one; intended (Rule 8 applies to them too).
- **Rollback strategy:** remove the `PreToolUse` block from `settings.json`.

## Operational Checklist (DoR / DoD)

- [ ] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [ ] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS — no Must fix or Should fix; live smoke test pending (needs a session started after the settings change)`.
