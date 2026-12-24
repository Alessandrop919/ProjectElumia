# TASK-0149: Root: Permission Rules for Secrets, Approved Docs, and Dependencies

- **ID:** `TASK-0149`
- **Tracking Issue:** `#229`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `TASK-0148`
- **Size estimate:** `1 files / ~30 lines`

## Technical Objective

The main Claude Code session lacks protections that Antigravity already enforces through `hook-antigravity-guard.mjs`. Add native permission rules, with no new hook. It follows `TASK-0148` because both edit the same file.

## File Scope

- **Files to read before starting:** `.claude/settings.json`, `docs/operations/harness/antigravity.md` (line 70)
- **Files to create / modify:** `.claude/settings.json`
- **Files NOT to touch:** `.agents/hooks.json`, `scripts/agent-audit/**`, `docs/operations/harness/claude-code.md` (`TASK-0152`)

## Execution Plan

1. `deny`: add an `Edit(...)` rule for every path that already has a `Read(...)` deny rule (`.env` variants, `supabase/signing_keys.json`, `supabase/.temp/**`). `.env.example` stays editable. `CLAUDE.md` files stay out of scope: `pre-commit` already blocks them.
2. `ask`: add `Edit(/docs/product/**)`, `Edit(/docs/requirements/**)`, `Edit(/docs/designs/**)`, and `Edit(/docs/architecture/**)`.
3. `ask`, for both `Bash` and `PowerShell`: `pnpm add`, `uv add`, `npx expo install`, `npx expo-doctor`, and `npx eas-cli`, each with a trailing wildcard, in the style of the existing rules. Also cover the filtered forms used here: `pnpm * add *` and `uv * add *` (for example `pnpm --filter mobile add x`, `uv --directory apps/api add x`).
4. Check the rule syntax against the current Claude Code permissions documentation, in particular that `Edit` rules also cover the `Write` tool.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`, plus a JSON parse of `.claude/settings.json`.
- **Expected verification outcomes:** valid JSON and no removed rule. In a new session, editing a file in `docs/designs/` asks first (the user declines it). Verify the `.env` rules by comparing them with the `Read` rules and the documentation only: creating any `.env` file, even a dummy, is prohibited. Report every check not performed.

## Security and Data Impact

- **Data / Auth / Storage:** only adds restrictions, approved by the user on `2026-12-24`; review at `Deep`. If the harness blocks the edit, stop and give the user the exact JSON; never bypass the block.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** story close-out sessions will ask before editing `docs/requirements/`; `scripts/task-sync.mjs` is unaffected because it runs through the shell.
- **Rollback strategy:** remove the added rules.

## Review

- [x] Independent review verdict: `PASS` (Deep, 2 rounds) — `npx eas-cli` and `npx expo-doctor` rules widened to match `@latest`.
- [x] Live check in a new session (`2026-12-25`): `PASS` in both `acceptEdits` and `auto` modes — an `Edit` on `docs/designs/DESIGN_SYSTEM.md` was held for approval and the user declined it, while a control file in the repository root was created without a prompt.
- [ ] Not performed: the `.env` rules were compared with the `Read` rules and the documentation only, never tried live.
- Known limit: the documentation does not state that `ask` rules on `Edit` also cover writes made through the shell.
