# TASK-0066: Root: `task-sync` Rewrites `Derived Tasks` Links on Archive and Adds a Post-merge `sweep`

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0066`
- **Tracking Issue:** `#103`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none` (requires `scripts/task-sync.mjs` from `TASK-0058`, PR #101, on the working branch)

## Technical Objective

Remove the two manual closure steps that the PR-based delivery flow (`TASK-0068`, `TASK-0069`) would otherwise leave to the orchestrator (agent setup audit, `2026-12-18`, item 9):

1. **`archive` rewrites `Derived Tasks` links:** after moving `TASK-NNNN-*.md` into `docs/delivery/tasks/archive/<US-NNNN|misc>/`, rewrite every link to that file inside `docs/requirements/user-stories/US-*.md` to the archived path. Remove this item from the header's `Not handled` shortcut.
2. **New `sweep` command:** `node scripts/task-sync.mjs sweep [--dry-run]` finds task files with status `In Review` whose Tracking Issue is `CLOSED` (closed by a merged PR's `Closes #N`), then for each runs the existing `done` sync and `archive` (into the parent `US-NNNN` folder, or `misc` when the parent is `N/A`). It prints one line per task and a final count; `--dry-run` makes no network calls beyond reading Issue state and changes nothing. A parent `US-NNNN` whose derived tasks are all `Done` is reported, not auto-closed.

## File Scope

- **Files to read before starting:** `scripts/task-sync.mjs`, `scripts/task-sync.test.mjs`, one archived story for link shape (e.g. `docs/requirements/user-stories/US-0019-*.md`, section `Derived Tasks`)
- **Files to create / modify:**
  - Modify `scripts/task-sync.mjs`
  - Modify `scripts/task-sync.test.mjs`
- **Files NOT to touch:** `.agents/skills/**` (runner wiring is `TASK-0069`), task and story files outside test fixtures

## Execution Plan

1. Add a failing test for link rewriting (story fixture with a relative link to a task, archive it, assert the new relative path) and implement it in the archive path.
2. Add failing tests for `sweep` with an injected `gh` stub: closed + `In Review` is swept, open or not `In Review` is skipped, parent `N/A` goes to `misc`, `--dry-run` changes nothing.
3. Implement `sweep` reusing the existing status-sync and archive functions; update the usage header.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/task-sync.test.mjs`; `node scripts/task-sync.mjs sweep --dry-run`
- **Expected verification outcomes:** all tests pass, including the new boundary cases (no stories linking the task, two stories linking it, zero sweep candidates); the dry run lists candidates without changing any file.

## Security and Data Impact

- **Data / Auth / Storage:** none; uses local `gh` auth, prints no tokens.
- **Dependencies introduced:** none (Node built-ins only).

## Risks and Rollback

- **Known risks:** a wrong link rewrite silently breaks story links; covered by the targeted test.
- **Rollback strategy:** revert the two files.

## Operational Checklist (DoR / DoD)

- [ ] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [ ] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS (round 2) — round 1 Should fix (archive-before-sync validation, per-task failure isolation) resolved`.
