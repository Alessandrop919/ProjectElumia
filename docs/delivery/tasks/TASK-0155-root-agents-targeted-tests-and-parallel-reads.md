# TASK-0155: Root: Targeted Tests and Parallel Reads in Project Agents

- **ID:** `TASK-0155`
- **Tracking Issue:** `#245`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `2 files / ~3 lines`

## Technical Objective

Implementers run full test suites about twice per task, and reviewers issue independent reads one at a time. Make implementers run targeted tests while iterating and the full mandated checks once, and make reviewers batch independent reads.

## File Scope

- **Files to read before starting:** `.claude/agents/area-implementer.md`, `.claude/agents/independent-reviewer.md`
- **Files to create / modify:** `.claude/agents/area-implementer.md`, `.claude/agents/independent-reviewer.md`
- **Files NOT to touch:** `.claude/settings.json`, agent frontmatter, `scripts/**`

## Execution Plan

1. In `area-implementer.md`, merge this rule into the line `Run every check the area mandates after the final edit ...` without duplicating it, keeping the requirement to report real results and skipped checks: `While iterating, run only the tests for the files you changed; run the full mandated checks once, after the final edit.`
2. In `independent-reviewer.md`, add: `Issue independent reads and Git commands as parallel calls in one message.` It must not weaken the one-plain-command-per-call rule.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`, `node --test scripts/`.
- **Expected verification outcomes:** both pass; frontmatter is unchanged and each rule appears once.

## Security and Data Impact

- **Data / Auth / Storage:** none; tools and hooks are unchanged.
- **Dependencies introduced:** `none`

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED — summary of resolved findings]`.
