# TASK-0145: Root: Unbiased Review, PR State, CI, and Browser Check Rules in the Task Runner

- **ID:** `TASK-0145`
- **Tracking Issue:** `#225`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~15 lines`

## Technical Objective

Fix five orchestration gaps found by the workflow audit of `2026-12-24`:

1. **Biased first review:** `TASK-0123` to `TASK-0125` gave the round 1 reviewer lists of "Intended" choices.
2. **Lost work:** two commits were pushed after PR 184 had merged and stayed out of `main` for 4 days.
3. **Red merges:** the current GitHub plan has no branch protection, and PR 178 merged with a failing job.
4. **Context growth:** one browser check of the critical user journeys (CUJ) in the main context grew it from 166k to 289k tokens.
5. **Client regeneration in waves:** once API tasks regenerate the client, a parallel mobile task could typecheck against a half-written client.

## File Scope

- **Files to read before starting:** `.agents/skills/github-task-runner/SKILL.md`
- **Files to create / modify:** `.agents/skills/github-task-runner/SKILL.md`
- **Files NOT to touch:** `.claude/skills/**` (wrapper), `AGENTS.md`, `docs/operations/**`

## Execution Plan

1. Step 3 (implementer prompt): add the boundary rule (test exact limits and values just outside, one invalid field at a time), so that it also reaches harnesses without the `area-implementer` agent.
2. Step 4: round 1 reviewer prompts never state intended choices or deviations. The orchestrator records known deviations in the task file's `## Review` section as neutral `Deviations to assess` entries, and the reviewer judges them.
3. Step 4: run browser CUJ checks in an isolated `Standard` subagent that returns only a pass/fail table and the test data it left behind.
4. Step 6: before each push to a branch that has a PR, run `gh pr view --json state`; if it is `MERGED` or `CLOSED`, stop, branch again from `origin/main`, and open a new PR.
5. Step 6: mark the PR ready only when `gh pr checks` shows every job passed or skipped; otherwise fix the failure or keep the draft and report the failing job.
6. Step 1 (waves): a task that changes the API contract also writes `packages/api-client/` (`TASK-0143`), so it never shares a wave with an `apps/mobile` or `packages/api-client` task.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`.
- **Expected verification outcomes:** passes; the wrapper `description` still matches; the text uses harness-neutral terms only (`AGENT_TOOLING.md`, Portability Principles, item 2).

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** rules in a skill are not enforced mechanically; the merge remains a human decision.
- **Rollback strategy:** revert the commit.

## Review

- [x] Independent review verdict: `PASS` (round 1, two `Nice to have` items applied and confirmed).
