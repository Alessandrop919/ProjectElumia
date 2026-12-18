# TASK-0075: Root: Post-merge GitHub Action Running `task-sync sweep`

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0075`
- **Tracking Issue:** `#113`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0066` (`sweep` command), `TASK-0073` (CI workflow conventions); start only after both are merged into `main`
- **Size estimate:** `3 files / ~70 lines`

## Technical Objective

Remove the last manual closure step of the PR-based delivery flow: after a PR merges into `main`, the human currently runs `node scripts/task-sync.mjs sweep` by hand. Approved by the user on `2026-12-18`, including the token decision: a classic PAT with scopes `repo` and `project`, stored by the user as the repository secret `TASK_SYNC_TOKEN` (Mandatory Deep scope, `.github/workflows/`).

New `.github/workflows/post-merge-sweep.yml`:

- **Triggers:** `push` to `main` and `workflow_dispatch` (input `dry_run`, boolean). `concurrency` group `task-sweep`, `cancel-in-progress: false`.
- **Tokens:** `GITHUB_TOKEN` with `contents: write` only (push of the sweep branch); every `gh` call (Issues, labels, Project v2, PR creation) uses `GH_TOKEN: ${{ secrets.TASK_SYNC_TOKEN }}`. `GITHUB_TOKEN` cannot reach the user-owned Project v2, and PRs opened with it do not trigger CI. No other secrets.
- **Steps:** checkout (SHA-pinned, like `ci.yml`), setup Node (same version as `ci.yml`), run `node scripts/task-sync.mjs sweep` (`--dry-run` when requested). If the working tree changed, commit on `chore/task-sweep-<run_id>` with a bot identity, push without force, and open a PR to `main` with `gh pr create`; merge stays human. No changes means no branch and no PR.
- Fail the job when `sweep` exits non-zero (partial failures are already reported per task by `sweep`).

Update the two places that describe the manual sweep so they describe the automatic one, keeping the manual command as fallback.

## File Scope

- **Files to read before starting:** `.github/workflows/ci.yml` (action pins, Node version), `scripts/task-sync.mjs` (header usage and `sweepTasks`), `docs/delivery/AGENT_WORKFLOW.md` (step 5 of the delivery phase, line ~53)
- **Files to create / modify:**
  - Create `.github/workflows/post-merge-sweep.yml`
  - Modify `docs/delivery/AGENT_WORKFLOW.md` (the `task-sync sweep` sentence only)
  - Modify `.agents/skills/github-task-runner/SKILL.md` (the sentence on `task-sync sweep` only, line ~25)
- **Files NOT to touch:** `scripts/task-sync.mjs` and its tests; `.github/workflows/ci.yml`; `pnpm-workspace.yaml` (`TASK-0076`)

## Execution Plan

1. Confirm with the user that the secret `TASK_SYNC_TOKEN` exists (`gh secret list`); stop if it does not.
2. Write the workflow with pinned actions, minimal permissions, concurrency and the conditional commit/PR step.
3. Update the two docs sentences.
4. After merge, run it via `workflow_dispatch` with `dry_run: true`, then observe one real post-merge run.

## Verification and Test Plan

- **Commands to run:** read the YAML back for structure; `gh workflow run post-merge-sweep.yml -f dry_run=true` then `gh run view <id> --log`; after a real merge, `gh run list --workflow post-merge-sweep.yml`.
- **Expected verification outcomes:** the dry run lists candidates and changes nothing; a real run with a merged `In Review` task opens one sweep PR whose diff moves the task file to `archive/` with `Status: Done`, the Issue carries `status:done`, and the Project item is `Done`; a run with no candidates opens no PR. `sweep` logic itself is covered by `TASK-0066` tests.

## Security and Data Impact

- **Data / Auth / Storage:** none. Mandatory Deep: `push`/`workflow_dispatch` only (no `pull_request_target`), `contents: write` only on `GITHUB_TOKEN`, PAT read only from `secrets.TASK_SYNC_TOKEN` and never echoed, SHA-pinned actions, no push to `main`.
- **Dependencies introduced:** none (actions already approved with `TASK-0073`); new secret approved by the user on `2026-12-18`, created by the user.

## Risks and Rollback

- **Known risks:** a classic PAT has broad `repo` scope (`shortcut: classic PAT, move to a GitHub App or fine-grained token when it supports user-owned Projects v2`); an expired PAT makes every run fail visibly.
- **Rollback strategy:** delete the workflow file and restore the two sentences.

## Review

- [x] Independent review verdict: `PASS` (round 2). Round 1 findings resolved: PAT scoped to the two steps that need it; older open sweep PRs closed as superseded.
