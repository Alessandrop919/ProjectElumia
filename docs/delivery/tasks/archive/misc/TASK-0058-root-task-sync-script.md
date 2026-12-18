# TASK-0058: Root: `task-sync` Script for One-Command Task Status Sync and Archiving

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0058`
- **Tracking Issue:** `#94`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Replace the 3–4 manual `gh` calls per status transition in the task skills with one command, to cut orchestration tool calls and tokens. `node scripts/task-sync.mjs <TASK-NNNN|US-NNNN> <draft|ready|in-progress|in-review|blocked|done> [--dry-run]` must, in one run: rewrite the `- **Status:**` line of the canonical Markdown file, replace every `status:*` label on the mirrored Issue with the new one, set the Project `#1` `Status` field, and on `done` close the Issue. `node scripts/task-sync.mjs archive <TASK-NNNN> <US-NNNN|misc>` moves a task file into `docs/delivery/tasks/archive/<dir>/` and rewrites its non-sibling relative links for the two extra directory levels (rule in [github-task-runner](../../../../../.agents/skills/github-task-runner/SKILL.md), section `6. Final Report & Closure Gate`). It prints a single summary line per run.

## File Scope

- **Files to read before starting:** [github-task-runner SKILL.md](../../../../../.agents/skills/github-task-runner/SKILL.md) sections `2`, `5`, `6`; [github-task-planner SKILL.md](../../../../../.agents/skills/github-task-planner/SKILL.md) section `4` (label taxonomy); [AGENT_TOOLING.md](../../../../operations/AGENT_TOOLING.md) section `GitHub Delivery Mirror & Workspace Task Skills` (project node ID and `Status` field ID); `scripts/agent-audit/delegation-report.mjs` (existing script style)
- **Files to create / modify:**
  - Create `scripts/task-sync.mjs`
  - Create `scripts/task-sync.test.mjs`
- **Files NOT to touch:** `.agents/skills/**` (updated in `TASK-0063`), `package.json`, any lockfile

## Execution Plan

1. Write `node:test` tests first for the pure functions: Status-line rewrite, label diff (remove all `status:*`, add one), Issue-number parsing from `- **Tracking Issue:**`, and archive link rewrite (`../` -> `../../../`, `../../` -> `../../../../`, `../../../` -> `../../../../../`; sibling links and absolute URLs untouched).
2. Implement with Node built-ins only; call `gh` through `execFileSync` with argument arrays (no shell strings). Resolve the Project item and `Status` option IDs from the API instead of relying on `gh project item-edit --url`, which the current skills use but `gh` may not accept.
3. `--dry-run` prints the planned `gh` calls and file edits without executing them. Fail with a non-zero exit and a one-line reason when the file, Issue number or Project item is missing; never leave the three mirrors half-updated without saying which ones changed.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/task-sync.test.mjs`; `node scripts/task-sync.mjs TASK-0057 in-review --dry-run`
- **Expected verification outcomes:** tests fail if a sibling link is rewritten, if a non-`status:*` label is removed, or if a Status line inside a code block is changed; the dry run prints exactly one file edit and the expected `gh` calls.

## Security and Data Impact

- **Data / Auth / Storage:** uses the local `gh` authentication; never prints tokens.
- **Dependencies introduced:** `none` (Node built-ins only)

## Risks and Rollback

- **Known risks:** partial update if a `gh` call fails mid-run.
- **Rollback strategy:** delete the two new files.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (round 2). Round 1 raised one blocking Should fix (silent overwrite of an existing archive target on the plain-rename path) and a missing test for it; both resolved.
