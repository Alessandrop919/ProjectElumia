# TASK-0154: Root: Add a Shell Rule for Missing Python and Masked Pipe Failures

- **ID:** `TASK-0154`
- **Tracking Issue:** `#244`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~1 lines`

## Technical Objective

Agents on the Windows host repeatedly call `python`, which is only the Microsoft Store alias and fails, and pipe checks into `tail`, which reports a failed test, lint, or typecheck run as successful. Add one rule to the root instructions that covers both.

## File Scope

- **Files to read before starting:** `apps/api/AGENTS.md` (commands run through `uv`)
- **Files to create / modify:** `AGENTS.md`
- **Files NOT to touch:** `apps/**`, `supabase/**`, `.claude/**`

## Execution Plan

1. Add this bullet to the `Implementation & Testing` section, before `Verification`:
   `- **Shell:** on the Windows host `python`/`python3` are Microsoft Store aliases that fail; use `node`, or `uv run python` from `apps/api/`. Never let a pipe hide a failed check: in Bash, run `set -o pipefail` before piping a check into `tail`/`head`/`grep`.`

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`, `node --test scripts/`.
- **Expected verification outcomes:** both pass; `AGENTS.md` gains exactly one bullet.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED — summary of resolved findings]`.
