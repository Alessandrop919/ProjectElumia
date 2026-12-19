# TASK-0078: Root: Align Claude Code Git/Env Permissions, Reviewer Default & `api-client` Rule

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0078`
- **Tracking Issue:** `#120`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `3 files / ~45 lines`

## Technical Objective

Eliminate the permission and adapter asymmetries between Claude Code and repository governance (multi-harness audit, `2026-12-19`; approved by the user on `2026-12-19`):

1. **`.claude/settings.json` permissions:**
   - Remove non-destructive PR-delivery commands (`git commit *`, `git -* commit *`, `git push *`, `git -* push *`, `gh pr create *`, and `git switch -c *` / allow branch creation while keeping destructive `git switch`/`git checkout`/`git restore` gated, or remove `git switch *` from `ask` while keeping `git checkout *`, `git restore *`, `git reset --hard*`, `git rebase *`, `git merge *`, `git clean *`, `git branch -*d *`, `git branch -*m *`, `gh pr merge *` in `ask`) across both `Bash(...)` and `PowerShell(...)` so the orchestrator can execute the PR-based delivery rule of [AGENTS.md](../../../../../AGENTS.md) without per-task interruptions. Keep every `deny` rule (`--force`, `-f`, `+`, `--no-verify`, `commit -n`, `core.hooksPath`) intact.
   - Close the `.env.*` secret-read gap: add `"Read(/**/.env.*)"` to `permissions.deny` and `"Read(/**/.env.example)"` to `permissions.allow` so `.env.production`, `.env.test`, and any other `.env.*` variant are blocked while `.env.example` stays readable.
2. **`.claude/agents/independent-reviewer.md` default model:** change frontmatter `model: opus` to `model: sonnet` so the fallback safety net matches the `Standard` reviewer floor in [MODEL_ROUTING.md](../../../../operations/MODEL_ROUTING.md) (`opus` remains passed explicitly for `Deep` / `Mandatory Deep` scopes).
3. **`.claude/rules/api-client.md`:** create a 6-line path-scoped rule (`paths: ["packages/api-client/**"]`) matching `.claude/rules/{api,mobile,supabase}.md`, instructing Claude Code to read `packages/api-client/README.md` if not already in context and never hand-edit `src/generated/`.

## File Scope

- **Files to read before starting:** `.claude/settings.json`, `.claude/agents/independent-reviewer.md`, `.claude/rules/api.md`, `packages/api-client/README.md`
- **Files to create / modify:**
  - Modify `.claude/settings.json`
  - Modify `.claude/agents/independent-reviewer.md`
  - Create `.claude/rules/api-client.md`
- **Files NOT to touch:** `.claude/settings.local.json`, `scripts/agent-audit/*`, `docs/operations/harness/claude-code.md` (`TASK-0085`), `docs/INDEX.md` (`TASK-0087`)

## Execution Plan

1. Update `.claude/settings.json` `permissions` (`allow`, `deny`, `ask`) per objective item 1, preserving existing `hooks`.
2. Update `model: sonnet` in `.claude/agents/independent-reviewer.md` frontmatter.
3. Create `.claude/rules/api-client.md` with `paths: ["packages/api-client/**"]`.
4. Validate JSON syntax and frontmatter formatting.

## Verification and Test Plan

- **Commands to run:** `node -e "JSON.parse(require('node:fs').readFileSync('.claude/settings.json','utf8'))"` and inspect `git diff` across all three files.
- **Expected verification outcomes:** `.claude/settings.json` parses cleanly; all force-push / `--no-verify` / `core.hooksPath` `deny` entries and destructive `ask` entries (`merge`, `rebase`, `reset --hard`, `restore`, `clean`, `branch -d/-m`, `gh pr merge`) remain intact; `Read(/**/.env.*)` is denied while `.env.example` is allowed; `independent-reviewer.md` defaults to `sonnet`.

## Security and Data Impact

- **Data / Auth / Storage:** none. Strengthens secret-read denial across all `.env.*` variants and aligns Git prompts with approved `AGENTS.md` gates (human approval granted `2026-12-19`). Subagent Git mutations are separately hard-blocked in `TASK-0080`.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** if Claude Code evaluates `deny` strictly after `allow` (or vice versa) for `.env.example`, verify precedence against `https://code.claude.com/docs/en/settings` (`deny` overrides `allow` in Claude Code settings; if `Read(/**/.env.*)` also blocks `.env.example`, list explicit `.env.development`, `.env.staging`, `.env.production`, `.env.test` patterns instead so `.env.example` stays readable).
- **Rollback strategy:** revert the three files via Git.

## Review

- [x] Independent review verdict: `PASS` (Round 2; Round 1 `BLOCKED` resolved 3 `Must fix` findings in `.claude/settings.json` — destructive `git switch` `-C`/combined `-f` flags, remote branch deletion via `git push`, and global-option `git -* push -f`/`+` + combined `-uf`/`-an` flags — plus `Nice to have #4` short `.env.*` variants. Runtime trade-offs noted: applied the line 51 explicit `.env.*` deny-list fallback so `Read(/**/.env.example)` stays readable under Claude Code's `deny`-before-`allow` precedence; `PowerShell(git switch -C*)` is fail-closed and may prompt on `git switch -c` due to case-insensitive PowerShell rule matching).
