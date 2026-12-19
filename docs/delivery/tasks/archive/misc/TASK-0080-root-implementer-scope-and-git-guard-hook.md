# TASK-0080: Root: Fail-Closed Scope & Git Guard Hook for `area-implementer`

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0080`
- **Tracking Issue:** `#122`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `2 files / ~150 lines`

## Technical Objective

Prevent `area-implementer` subagents in Claude Code from executing Git mutations or modifying protected repository documents/secrets once orchestrator Git permissions are unlocked by `TASK-0078` (multi-harness audit, `2026-12-19`; approved by the user on `2026-12-19`):

1. **New `scripts/agent-audit/hook-implementer-scope-guard.mjs` (Node built-ins only, fail-closed like `hook-reviewer-readonly-bash.mjs`):**
   - Inspects Claude Code `PreToolUse` payloads (`tool_name`, `tool_input`).
   - **File write/read guards (`Edit`, `Write`, `MultiEdit`, `NotebookEdit`, `Read`):**
     - Deny reading or writing `.env` / `.env.*` (except `.env.example`), `supabase/signing_keys.json`, and `supabase/.temp/**` (path-normalized across `/` and `\`, rejecting `..` traversal outside repo root if resolvable).
     - Deny writing (`Edit`, `Write`, `MultiEdit`, `NotebookEdit`) to approved specification directories that `Area Implementer` must never autonomously edit per [AGENTS.md](../../../../../AGENTS.md): `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`, as well as `CLAUDE.md` / `.claude/CLAUDE.md`.
   - **Shell command guards (`Bash`, `PowerShell`):**
     - Deny Git history/branch/remote/PR mutations reserved strictly to the orchestrator or human: `git commit`, `git push`, `git switch`, `git checkout`, `git merge`, `git rebase`, `git reset`, `git branch -d/-D/-m/-M`, `git tag`, and `gh pr *` / `gh issue *` / `gh project *` (matching subcommands even after global flags like `git -C <dir> commit` or chained via `;`, `&&`, `||`, `|`, newlines). Allow read-only Git (`status`, `diff`, `log`, `show`) and area verification commands (`uv`, `pnpm`, `npx`, `node`).
   - Fails closed (`exit 2` + `permissionDecision: "deny"`) on malformed JSON or missing `tool_input`.
2. **Register in `.claude/agents/area-implementer.md` frontmatter:** attach `PreToolUse` hooks matching `Bash|PowerShell|Edit|Write|MultiEdit|NotebookEdit|Read` pointing to `${CLAUDE_PROJECT_DIR}/scripts/agent-audit/hook-implementer-scope-guard.mjs` (`timeout: 10`, `onFailure: block`).

## File Scope

- **Files to read before starting:** `.claude/agents/area-implementer.md`, `.claude/agents/independent-reviewer.md`, `scripts/agent-audit/hook-reviewer-readonly-bash.mjs` (lines 1–65 and 144–198), `scripts/agent-audit/hook-reviewer-readonly-bash.test.mjs` (lines 1–80)
- **Files to create / modify:**
  - Create `scripts/agent-audit/hook-implementer-scope-guard.mjs`
  - Create `scripts/agent-audit/hook-implementer-scope-guard.test.mjs`
  - Modify `.claude/agents/area-implementer.md`
- **Files NOT to touch:** `.claude/settings.json` (`TASK-0078`), `scripts/agent-audit/hook-reviewer-readonly-bash.mjs`, `docs/INDEX.md` (`TASK-0087`)

## Execution Plan

1. Write comprehensive tests in `hook-implementer-scope-guard.test.mjs` covering: blocked `git commit`/`push`/`switch`/`gh pr create` (plain, chained with `&&`/`;`, and with `git -C . commit`), allowed `npx jest` / `uv run pytest -rs` / `git diff`, blocked writes to `docs/designs/DESIGN_SYSTEM.md` and `docs/product/PRODUCT_BRIEF.md` (including Windows backslashes and `./` / `../` segments), allowed writes to `apps/api/...` and `docs/delivery/tasks/...`, blocked read/write on `apps/api/.env` vs allowed `apps/api/.env.example`, and fail-closed exit `2` on invalid JSON.
2. Implement `hook-implementer-scope-guard.mjs` with zero external dependencies.
3. Add the `hooks.PreToolUse` block to `.claude/agents/area-implementer.md`.
4. Run the full `scripts/` test suite.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/agent-audit/hook-implementer-scope-guard.test.mjs` and `node --test scripts/`.
- **Expected verification outcomes:** all unit and CLI subprocess tests pass (`exit 0` on allowed area edits/checks, `exit 2` with `permissionDecision: "deny"` on prohibited Git mutations, approved-doc edits, secret files, and malformed payloads).

## Security and Data Impact

- **Data / Auth / Storage:** none. Mechanically enforces subagent least-privilege and orchestrator-only Git delivery rules (approved `2026-12-19`).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** overly broad regexes on shell commands could block commit-message-like strings inside `npx jest -t "commit"` — tokenize shell segments and match `git` / `gh` as command invocations rather than substring-matching `"commit"` anywhere in arguments.
- **Rollback strategy:** remove the `hooks:` block from `.claude/agents/area-implementer.md` and delete the new hook script and test.

## Review

- [x] Independent review verdict: `PASS` (Round 2 — resolved 5 Round 1 findings: shell line continuations, multi-token/combined-flag shell wrappers, relative paths with `cwd` outside `CLAUDE_PROJECT_DIR`, `env -S`/`exec -a` wrappers, and Windows trailing dots/spaces normalization; 1 Nice to have on `$'...'` ANSI-C quoting left non-blocking).
