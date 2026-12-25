# TASK-0156: Root: Run CI on PRs to `feat/frontend-overhaul`

- **ID:** `TASK-0156`
- **Tracking Issue:** `#252`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~3 lines`
- **Planned PR:** 1/7, into `feat/frontend-overhaul`

## Technical Objective

Run CI on PRs to `feat/frontend-overhaul`.

## File Scope

- **Files to read before starting:** `.github/workflows/ci.yml`
- **Files to create / modify:** `.github/workflows/ci.yml`
- **Files NOT to touch:** other triggers and jobs of the workflow

## Execution Plan

1. Add `feat/frontend-overhaul` to `on.pull_request.branches`.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** CI starts on the PR.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no findings on the workflow change).
