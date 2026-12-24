# TASK-0144: Root: OpenAPI Drift Check in `pre-push`

- **ID:** `TASK-0144`
- **Tracking Issue:** `#224`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Blocked` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `TASK-0143`
- **Size estimate:** `1 files / ~20 lines`

## Technical Objective

Block a push whose API contract differs from `packages/api-client/openapi.json`, the most frequent CI failure (8 of the last 15). It needs `TASK-0143` first: until contract changes ship with their regeneration, the check would block the planned workflow.

## File Scope

- **Files to read before starting:** `.githooks/pre-push`, `apps/api/scripts/export_openapi.py`, `apps/api/AGENTS.md` (section `Commands`)
- **Files to create / modify:** `.githooks/pre-push`
- **Files NOT to touch:** `.githooks/pre-commit` (`TASK-0142`), `.github/workflows/**`, `apps/api/**`

## Execution Plan

1. In the existing ref loop, keep the `main`/`master` block first. Skip deleted refs (all-zero local SHA). For the others, flag the push when `origin/main...<local sha>` touches `apps/api/` or `packages/api-client/openapi.json`; with no `origin/main`, do not flag.
2. After the loop, when flagged, run `uv run --no-sync --directory apps/api python scripts/export_openapi.py --check` with stdin from `/dev/null`. On drift, exit `1` and print the two regeneration commands from `packages/api-client/README.md`.
3. If `uv` or `apps/api/.venv` is missing, print a warning and allow the push: the hook must never download packages, and CI still checks. Add a `shortcut:` comment that the check reads the working tree, not the pushed commit.

## Verification and Test Plan

- **Commands to run:** `sh -n .githooks/pre-push`, then push scenarios run by the **orchestrator** (an implementer's guard denies `git push`) from a disposable clone to a local bare repository, both under the scratch directory. First run `uv sync --locked --offline` in the clone's `apps/api/`, so that it checks its own code; if the local `uv` cache is incomplete, stop and ask.
- **Expected verification outcomes:** blocked: push to `main`; an API route change without regeneration. Allowed: the same change after regeneration; a docs-only push (no `uv` call); a branch deletion; the clone after removing its `apps/api/.venv` (with a warning). Record each result and the added time (~1.1 s expected).

## Security and Data Impact

- **Data / Auth / Storage:** none. The export needs no `.env` file or database.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** uncommitted API edits can block an unrelated push; the message must say that the working tree is checked.
- **Rollback strategy:** revert the commit.

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED — summary of resolved findings]`.
