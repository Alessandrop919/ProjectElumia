# TASK-0081: Root: Activate Antigravity `.agents/hooks.json` (`--enforce`, File/Cmd Guard & Debounced `Stop`)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0081`
- **Tracking Issue:** `#123`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `3 files / ~210 lines`

## Technical Objective

Bring Antigravity up to deterministic guardrail parity with Claude Code by activating `.agents/hooks.json` (multi-harness audit, `2026-12-19`; explicit human approval granted on `2026-12-19` per [harness/antigravity.md](../../../../operations/harness/antigravity.md)):

1. **New `scripts/agent-audit/hook-antigravity-guard.mjs` (+ `.test.mjs`):**
   - Consumes Antigravity `PreToolUse` camelCase JSON on `stdin` (`toolCall.name`, `toolCall.args`, `cwd`) and emits strict Antigravity `PreToolUse` JSON on `stdout` (`{"decision": "allow" | "deny" | "force_ask", "reason"?: "..."}`, `exit 0` so Antigravity honors the decision instead of failing open on non-zero exit!).
   - **`read_file` / `write_file` / `edit_file` (`args.Path`):**
     - `"deny"` on `.env` / `.env.*` (except `.env.example`), `supabase/signing_keys.json`, `supabase/.temp/**`, and `CLAUDE.md` / `CLAUDE.local.md` / `.claude/CLAUDE.md`.
     - `"force_ask"` on `write_file` / `edit_file` targeting `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, or `docs/architecture/**`.
   - **`run_command` (`args.CommandLine`):**
     - `"deny"` on `git push` with `--force` / `-f` / `+ref`, `git` with `--no-verify` or `commit -n` or `core.hooksPath=`, and `npx expo-doctor` / `npx eas-cli` without `--no-install`.
     - `"force_ask"` on `git reset --hard`, `git rebase`, `git merge`, `git branch -d/-D`, and `gh pr merge`.
2. **Debounce `scripts/agent-audit/hook-stop-report.mjs` (+ `.test.mjs`):**
   - Before spawning `delegation-report.mjs` across the entire `brain/` directory, check whether `.dev/logs/pre-invoke-subagent.jsonl` contains at least one entry matching `payload.conversationId` (when `conversationId` is provided in the `Stop` payload). If no subagent was invoked in the current conversation, skip scanning `brain/` and exit immediately (<5ms) emitting `{}` (or valid Antigravity `Stop` allow JSON without unrecognized keys). Note: verify the exact Antigravity `Stop` stdout contract (`{}` vs `{"decision": "allow"}` — anything other than `"decision": "continue"` allows stopping, and keys outside `decision`/`reason` must never be emitted).
3. **Create `.agents/hooks.json`:**
   - Note that Antigravity executes hook commands with `.agents/` as working directory (`node ../scripts/agent-audit/...`).
   - Register:
     - `subagent-model-audit`: `PreToolUse` matcher `"invoke_subagent"` -> `node ../scripts/agent-audit/hook-pre-invoke-subagent.mjs --enforce` (`timeout: 5`).
     - `workspace-safety-guard`: `PreToolUse` matcher `"read_file|write_file|edit_file|run_command"` -> `node ../scripts/agent-audit/hook-antigravity-guard.mjs` (`timeout: 5`).
     - `delegation-session-report`: `Stop` -> `node ../scripts/agent-audit/hook-stop-report.mjs` (`timeout: 20`).

## File Scope

- **Files to read before starting:** `scripts/agent-audit/hook-pre-invoke-subagent.mjs`, `scripts/agent-audit/hook-stop-report.mjs`, `docs/operations/harness/antigravity.md` (lines 51–94), `.claude/settings.json` (lines 30–96 for parity rules)
- **Files to create / modify:**
  - Create `.agents/hooks.json`
  - Create `scripts/agent-audit/hook-antigravity-guard.mjs`
  - Create `scripts/agent-audit/hook-antigravity-guard.test.mjs`
  - Modify `scripts/agent-audit/hook-stop-report.mjs`
  - Create `scripts/agent-audit/hook-stop-report.test.mjs`
- **Files NOT to touch:** `scripts/agent-audit/hook-pre-invoke-subagent.mjs`, `docs/operations/harness/antigravity.md` (`TASK-0085`), `docs/INDEX.md` (`TASK-0087`)

## Execution Plan

1. Write unit tests in `hook-antigravity-guard.test.mjs` for `read_file`/`write_file`/`edit_file` (`.env`, `.env.local`, `.env.example`, `signing_keys.json`, `supabase/.temp/x`, `CLAUDE.md`, `docs/designs/DESIGN_SYSTEM.md`, `apps/api/src/api/main.py`) and `run_command` (`git push --force`, `git commit --no-verify`, `git reset --hard`, `gh pr merge`, `git commit -m "ok"`, `npx --no-install jest`).
2. Implement `hook-antigravity-guard.mjs` exiting `0` with strict `{"decision", "reason"}` protojson-compatible output.
3. Add `conversationId` fast-skip check in `hook-stop-report.mjs` and test both the 0-delegation fast-exit path and the active-delegation path in `hook-stop-report.test.mjs`.
4. Create `.agents/hooks.json` and verify paths from `.agents/` CWD.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/agent-audit/`; `node -e "JSON.parse(require('node:fs').readFileSync('.agents/hooks.json','utf8'))"`; verify relative script paths from `.agents/` (`Push-Location .agents; node ../scripts/agent-audit/hook-pre-invoke-subagent.mjs --enforce ...; Pop-Location`).
- **Expected verification outcomes:** all tests in `scripts/agent-audit/` pass; `hook-pre-invoke-subagent.mjs --enforce` emits `{"decision":"deny",...}` when `Model` is omitted; `hook-antigravity-guard.mjs` emits `deny` / `force_ask` / `allow` accurately; `hook-stop-report.mjs` exits without spawning `delegation-report.mjs` when `conversationId` has zero logged delegations.

## Security and Data Impact

- **Data / Auth / Storage:** none. Activates deterministic secret/Git/model guards in Antigravity (approved `2026-12-19`). Metadata-only logs remain in gitignored `.dev/logs/`.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Antigravity parses hook `stdout` strictly via protojson (unknown keys fail open); emit only documented `PreToolUse` (`decision`, `reason`) and `Stop` (`decision`, `reason`) fields, and always `exit 0` on `"deny"` / `"force_ask"`.
- **Rollback strategy:** set `"enabled": false` in `.agents/hooks.json` or delete `.agents/hooks.json` and revert the hook files.

## Review

- [x] Independent review verdict: `PASS` (Round 2 — resolved 3 blocking findings + 1 hardening item from Round 1: `git config` `core.hooksPath` value-flag/set/unset bypasses, `npx -c`/`--call` shell-wrapper bypass, Windows NTFS `::$DATA` ADS bypass, and relative `payloadCwd` guard; 1 Nice to have on deduplicating shared path/shell helpers deferred out of scope).
