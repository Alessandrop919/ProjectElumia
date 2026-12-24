# TASK-0146: Root: Split Large User Stories into Sequential Area PRs

- **ID:** `TASK-0146`
- **Tracking Issue:** `#226`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `TASK-0145`
- **Size estimate:** `3 files / ~15 lines`

## Technical Objective

PR 165 added 30,144 lines and PR 209 added 8,192, too many for a human review. The user approved this rule: a User Story with more than 5 tasks is delivered as sequential PRs, one per area, each with at most 5 tasks, green, and mergeable on its own. Story-less batches keep the limit of 4 tasks per PR.

## File Scope

- **Files to read before starting:** `AGENTS.md` (section `Security & Git Prohibitions`), `.agents/skills/github-task-planner/SKILL.md` (steps 2 and 5), `.agents/skills/github-task-runner/SKILL.md` (steps 0, 5, and 6), `docs/operations/MODEL_ROUTING.md` (section `Task Size and Context Budget`)
- **Files to create / modify:** `AGENTS.md`, `.agents/skills/github-task-planner/SKILL.md`, `.agents/skills/github-task-runner/SKILL.md`
- **Files NOT to touch:** `docs/operations/MODEL_ROUTING.md` (`TASK-0147`; its session budget is a separate limit and stays valid), `docs/delivery/**`

## Execution Plan

1. `AGENTS.md`, `Branch/PR & clean tree`: replace `max 1 User Story or 4 story-less tasks/PR` with a one-line form of the new rule.
2. Planner, step 2: the breakdown shows the PR of each task. Default order: `supabase`, `apps/api` with the regenerated client, `apps/mobile`, `docs`. An area with more than 5 tasks gets several PRs.
3. Planner, step 5: when tasks will run in parallel sessions or in several PRs, deliver the planning files first in a docs-only PR, because each execution branch starts from `origin/main`. Replace the sentence "It never opens a PR (the runner opens it with the first implemented task)" with this exception; it still never merges.
4. Runner, step 6: a batch is one planned PR. Start the next PR from `origin/main` only after the previous one is merged; never stack PRs. In step 5, move the parent story to `In Review` when every task is `In Review` **or `Done`**, because the sweep closes the tasks of already merged PRs.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`, and a search for `4 tasks` and `story-less` in `AGENTS.md`, `.agents/`, and `docs/` (excluding `docs/delivery/tasks/`).
- **Expected verification outcomes:** governance passes; no remaining text contradicts the new rule; `AGENTS.md` grows by at most one line.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** more human merges per story. A partial story on `main` must stay safe, so user-facing entry points ship in the last mobile PR.
- **Rollback strategy:** revert the commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; round 1 `Must fix`, planned PR grouping not saved, resolved).
