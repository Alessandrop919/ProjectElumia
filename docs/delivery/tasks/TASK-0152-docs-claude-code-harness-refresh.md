# TASK-0152: Docs: Refresh the Claude Code Harness File

- **ID:** `TASK-0152`
- **Tracking Issue:** `#232`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `TASK-0138`, `TASK-0139`, `TASK-0140`, `TASK-0141`, `TASK-0147`, `TASK-0148`, `TASK-0149`
- **Size estimate:** `1 files / ~25 lines`

## Technical Objective

`docs/operations/harness/claude-code.md` is outdated: it names 5.5 models while 5.6 runs, records a startup cost of 47.7k tokens while sessions now start at 76-93k, and sets a 120k stop threshold that 70 of 112 sessions exceeded. Align it with the current state and with the hooks and permissions changed by the tasks it depends on.

## File Scope

- **Files to read before starting:** `docs/operations/harness/claude-code.md`, `.claude/settings.json`, `.claude/agents/area-implementer.md`, `docs/operations/MODEL_ROUTING.md` (sections `Subagent Model Selection` and `Task Size and Context Budget`)
- **Files to create / modify:** `docs/operations/harness/claude-code.md`
- **Files NOT to touch:** `docs/operations/harness/antigravity.md`, `docs/operations/MODEL_ROUTING.md`, `.claude/**`

## Execution Plan

1. Update the primary-session models to the versions observed in current transcripts.
2. Measure and date the startup cost of a main session, `area-implementer` (after its tool allowlist), and `independent-reviewer`, from the first assistant entry of recent transcripts (metadata only).
3. Replace the threshold with the approved one: stop or compact at ~80k tokens above the measured startup, and never beyond ~180k in total. If the new measurements make these numbers unreasonable, report it instead of choosing others.
4. Update the descriptions of `area-implementer` tools, quoted heredocs, the reviewer's own-checkout `git -C`, the delegation log (skipped events, `Task ID`), the `ruff` post-edit hook, and the new permission rules.
5. In `Project Agents`, and in the `Deep` row of the `Subagents` table, qualify "every Mandatory Deep scope" and the `opus` implementer rule with a reference to the read-only endpoint exception in `MODEL_ROUTING.md`, and note that disabling unused connectors in the app lowers the startup cost.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`, and a search for `5.5`, `47,723`, and `120k` in the file.
- **Expected verification outcomes:** governance passes; no outdated value remains; every described hook and rule matches the code on `main`.

## Security and Data Impact

- **Data / Auth / Storage:** none. Read only token and model metadata from transcripts, never their content.
- **Dependencies introduced:** `none`

## Review

- [x] Independent review verdict: `PASS` (round 2) — round 1 was `BLOCKED` on two permission descriptions (long-form branch deletes, `git switch -c` in PowerShell); both fixed, with two wording precisions.
