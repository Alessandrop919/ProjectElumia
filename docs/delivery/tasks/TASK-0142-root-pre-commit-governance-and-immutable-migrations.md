# TASK-0142: Root: Governance and Immutable-Migration Checks in `pre-commit`

- **ID:** `TASK-0142`
- **Tracking Issue:** `#222`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~20 lines`

## Technical Objective

Broken links and index drift reach CI (3 of the last 15 failures) although `verify-governance.mjs` takes ~0.4 s locally, and nothing mechanical stops an edit to a migration already on `main`. Append both checks to `.githooks/pre-commit`. The user approved running governance at commit time rather than at push time.

This version extends one tried on a clone (it adds `--no-renames` to the first diff and the `T` filter): a broken link and an edit to an existing migration block the commit; a valid commit and a new migration pass.

```sh
# Same path filter as the `governance` job in .github/workflows/ci.yml.
governance='(^|/)(AGENTS\.md|README\.md|CLAUDE[^/]*|package-lock\.json|yarn\.lock)$|^(docs|\.agents|\.claude|\.githooks|\.github|scripts)/'
if git -c core.quotePath=false diff --cached --no-renames --name-only | grep -qE "$governance"; then
  # shortcut: checks the working tree, not the index; CI covers partially staged commits.
  node scripts/verify-governance.mjs >&2 || exit 1
fi

if git rev-parse --verify --quiet origin/main >/dev/null; then
  merged="$(git diff --cached --merge-base --no-renames --name-only --diff-filter=MDT origin/main -- supabase/migrations)"
  if [ -n "$merged" ]; then
    printf 'Blocked: migration already on main; add a new one instead:\n%s\n' "$merged" >&2
    exit 1
  fi
fi
```

## File Scope

- **Files to read before starting:** `.githooks/pre-commit`, `.github/workflows/ci.yml` (lines 38-58), `supabase/AGENTS.md`
- **Files to create / modify:** `.githooks/pre-commit`
- **Files NOT to touch:** `.githooks/pre-push` (`TASK-0144`), `.github/workflows/**`, `scripts/verify-governance.mjs`

## Execution Plan

1. Append the two blocks, keeping `set -eu` semantics and the existing branch, secret, and lockfile checks unchanged.
2. The **orchestrator**, not an implementer (its guard denies `git commit`), exercises the hook in a disposable clone under the scratch directory, after `git config core.hooksPath .githooks` in that clone.

## Verification and Test Plan

- **Commands to run:** `sh -n .githooks/pre-commit`, `node scripts/verify-governance.mjs`, and the clone scenarios below.
- **Expected verification outcomes:** blocked: a broken Markdown link under `docs/`; a linked document moved from `docs/` to `apps/mobile/`; a modified, deleted, or renamed migration that exists on `origin/main`. Allowed: a new migration; a further edit to a migration added on the same branch; a merge of a newer `origin/main` that brings new migrations; a commit touching only `apps/mobile/` (governance not run); a clone without `origin/main`. Record each observed result.

## Security and Data Impact

- **Data / Auth / Storage:** no schema change; protects applied migrations from edits.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** governance reads the working tree, not the index (marked `shortcut:`); a stale `origin/main` misses recent migrations. A legitimate correction of a merged migration needs a human commit.
- **Rollback strategy:** remove the appended blocks.

## Verification Results

Recorded `2026-12-24`. `sh -n .githooks/pre-commit` and `node scripts/verify-governance.mjs` pass. Disposable-clone scenarios, all as expected:

| Scenario | Observed |
| :--- | :--- |
| Broken Markdown link under `docs/` | blocked |
| Linked document moved from `docs/` to `apps/mobile/` | blocked |
| Modified, deleted, renamed migration present on `origin/main` | blocked (each) |
| New migration; further edit of a same-branch migration | allowed (each) |
| Merge of a newer `origin/main` with a new migration (`--no-commit`, then `git commit`) | allowed |
| Commit touching only `apps/mobile/`, unstaged broken link in `docs/` | allowed (governance not run) |
| Clone without `origin/main`, edit of a merged migration | allowed |
| Valid `README.md` commit | allowed |

## Review

- [x] Independent review verdict: `PASS` (no blocking findings; nice to have: an incoming migration stays editable while a merge of `origin/main` is unfinished, inferred and not run).
