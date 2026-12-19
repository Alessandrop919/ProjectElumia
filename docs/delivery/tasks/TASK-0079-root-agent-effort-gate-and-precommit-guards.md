# TASK-0079: Root: Enforce `effort` & `opus/high` Gate in `Agent` Hook and Harden `.githooks/pre-commit`

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0079`
- **Tracking Issue:** `#121`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `2 files / ~110 lines`

## Technical Objective

Convert two probabilistic text rules into deterministic local hooks (multi-harness audit, `2026-12-19`; approved by the user on `2026-12-19`):

1. **`scripts/agent-audit/hook-agent-require-model.mjs` (`effort` & `opus/high` gate):**
   - Require every non-`fork` `Agent` delegation to pass both a non-blank `model` AND an explicit `effort` in `{"low", "medium", "high"}` (deny when `effort` is missing, blank, or outside the allowlist, naming `docs/operations/harness/claude-code.md`).
   - When `model` resolves to Opus (`opus` or `claude-opus*`, case-insensitive) and `effort` is `"high"`, emit `permissionDecision: "ask"` with a clear reason citing the `high` Effort Exceptions in `docs/operations/harness/claude-code.md` so Claude Code prompts the human for explicit confirmation instead of running silently. Deny `effort: "max"` (or any unapproved value). Keep fail-open behavior on malformed hook stdin payloads.
2. **`.githooks/pre-commit` deterministic repository guardrails:**
   - Keep the existing `main`/`master` block, and also block commits when the active branch name (if not detached HEAD) does not match `^(feat|fix|docs|chore)/` (catching `claude/*` branches early with an actionable `git branch -m` message).
   - Inspect `git diff --cached --name-only --diff-filter=ACMR` and block commits staging any of:
     - `.env` or `.env.*` (at any directory depth) except `.env.example`
     - `supabase/signing_keys.json` or `supabase/.temp/*`
     - `package-lock.json` or `yarn.lock` (at any depth)
     - `CLAUDE.md`, `CLAUDE.local.md`, or `.claude/CLAUDE.md` (which would silently disable `AGENTS.md` loading in Claude Code).

## File Scope

- **Files to read before starting:** `scripts/agent-audit/hook-agent-require-model.mjs`, `scripts/agent-audit/hook-agent-require-model.test.mjs`, `.githooks/pre-commit`, `docs/operations/harness/claude-code.md` (lines 13–31)
- **Files to create / modify:**
  - Modify `scripts/agent-audit/hook-agent-require-model.mjs`
  - Modify `scripts/agent-audit/hook-agent-require-model.test.mjs`
  - Modify `.githooks/pre-commit`
- **Files NOT to touch:** `.claude/settings.json` (`TASK-0078`), `.githooks/pre-push`, `docs/operations/harness/claude-code.md` (`TASK-0085`)

## Execution Plan

1. Add failing unit tests in `hook-agent-require-model.test.mjs` covering: missing `effort` -> `deny`; unknown/blank `effort` (`""`, `"max"`) -> `deny`; `sonnet` + `medium` -> `allow`; `opus` + `medium` -> `allow`; `opus` / `claude-opus-5-5` + `high` -> `ask`; `fork` without `model`/`effort` -> `allow`.
2. Update `decide()` and `main()` in `hook-agent-require-model.mjs` to emit `permissionDecision: "deny"` or `"ask"` via `hookSpecificOutput`.
3. Extend `.githooks/pre-commit` in portable POSIX `sh` (`LF` line endings per `.gitattributes`) with the branch-prefix and staged-file checks.
4. Test `.githooks/pre-commit` against allowed and blocked branch/file scenarios (without creating stray files in the tracked working tree).

## Verification and Test Plan

- **Commands to run:** `node --test scripts/agent-audit/hook-agent-require-model.test.mjs`; run `.githooks/pre-commit` in an isolated temporary Git repo (or subshell test) exercising boundary cases (`feat/ok`, `claude/bad`, `.env`, `apps/api/.env.local`, `apps/api/.env.example`, `CLAUDE.md`, `package-lock.json`).
- **Expected verification outcomes:** all unit tests pass; `.githooks/pre-commit` exits `1` on every forbidden branch/file and exits `0` on `chore/*` with `.env.example` staged, preserving LF line endings (`git diff --check`).

## Security and Data Impact

- **Data / Auth / Storage:** none. Adds deterministic pre-commit secret/SSOT protection and enforces user confirmation on `opus` + `high` delegations (approved `2026-12-19`).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** built-in EGM coordinator subagents spawning child reviewers without `effort` will receive the actionable `deny` message and retry with `model` + `effort`; detached HEAD during rebase/CI must not crash `git symbolic-ref` (handle empty branch gracefully or block only non-empty invalid branch names).
- **Rollback strategy:** revert `hook-agent-require-model.mjs`, its test, and `.githooks/pre-commit`.

## Review

- [x] Independent review verdict: `PASS` (Round 2; Round 1 `BLOCKED` resolved `Should fix #1` — case-insensitive filename folding via `LC_ALL=C tr 'A-Z' 'a-z'` in `.githooks/pre-commit` so `claude.md`/`.ENV`/`Package-Lock.json`/`Supabase/...` cannot bypass guards on Windows/macOS while keeping exact lowercase `.env.example` as the sole `.env.*` exception — plus `Nice to have #2` removing `MODEL_ROUTING.md Rule 8` misattribution from `DENY_EFFORT_REASON`; 14/14 unit tests and 22/22 temp-repo pre-commit cases passed).
