# TASK-0061: Root: Independent Reviewer Reads the Diff Itself Through a Read-only Git Bash Hook

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0061`
- **Tracking Issue:** `#97`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0059`
- **Human approval:** new hook approved by the user on `2026-12-18` (AGENTS.md Human Approvals, item 3).

## Technical Objective

Today `independent-reviewer` has only `Read, Grep, Glob`, so the orchestrator must load the full diff into its own context and paste it into the reviewer prompt. Give the reviewer `Bash`, restricted by a `PreToolUse` hook declared in the agent's frontmatter that allows only read-only Git inspection (`git diff`, `git show`, `git status`, `git log`) and denies everything else. Point the agent body to [REVIEW_RUBRIC.md](../../../REVIEW_RUBRIC.md) for priority order and finding format instead of "given by the caller". The reviewer stays read-only: it never edits files.

## File Scope

- **Files to read before starting:** `.claude/agents/independent-reviewer.md`; `scripts/agent-audit/hook-pre-invoke-subagent.mjs` (existing fail-safe hook style); [harness/claude-code.md](../../../../operations/harness/claude-code.md) sections `Project Agents` and `Adapter Layer`; Claude Code docs on subagent `hooks` frontmatter and `PreToolUse` input/decision format (https://code.claude.com/docs/en/sub-agents, https://code.claude.com/docs/en/hooks) — verify field names there, do not rely on memory
- **Files to create / modify:**
  - Modify `.claude/agents/independent-reviewer.md`
  - Create `scripts/agent-audit/hook-reviewer-readonly-bash.mjs`
  - Create `scripts/agent-audit/hook-reviewer-readonly-bash.test.mjs`
  - Modify `docs/operations/harness/claude-code.md` (section `Project Agents`: reviewer now inspects Git itself; remove "the caller provides the diff")
- **Files NOT to touch:** `.claude/settings.json` (changed in `TASK-0062`), `.agents/skills/**` (`TASK-0063`)

## Execution Plan

1. Write `node:test` tests first: allowed `git diff`, `git diff -- path`, `git show HEAD:file`, `git status --short`, `git log --oneline -5`; denied `git diff; rm x`, `git diff | sh`, `git diff && git commit`, `git diff > f`, `$(...)`, backticks, newline-separated commands, `git -c core.pager=... diff`, `git diff --output=f`, `git log --exec`-style options, `git checkout`, `npx ...`, empty command.
2. Implement the hook with Node built-ins: read the hook JSON from stdin, deny unless the command matches the allowlist with no shell metacharacters; on any parse error deny (fail closed, unlike the audit hooks).
3. Update the agent frontmatter (`tools: Read, Grep, Glob, Bash` + `hooks`) and body.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/agent-audit/hook-reviewer-readonly-bash.test.mjs`; one manual smoke run of `independent-reviewer` on a trivial diff, recording one allowed and one denied command.
- **Expected verification outcomes:** tests fail if any write-capable or chained command is allowed; the smoke run shows the deny message for a non-allowlisted command.

## Security and Data Impact

- **Data / Auth / Storage:** permission boundary of a subagent; deny-by-default. `.env` Read denies in `.claude/settings.json` still apply.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** an allowlist bypass would let the reviewer mutate the working tree; Windows shell quoting differences.
- **Rollback strategy:** revert the agent file and harness doc; delete the two new scripts.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (Deep, round 4). Resolved: implicit `git diff` no-index reads outside the repo (absolute, `..`, any `X:` drive prefix, `.env` names) denied; `%G`, `%+G`, `%-G` format placeholders (gpg) denied. Smoke run: `git diff --stat` allowed, `git diff --stat; echo smoke` denied by the hook.
