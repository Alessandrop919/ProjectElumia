# TASK-0148: Root: Run `ruff check` After Each Python Edit

- **ID:** `TASK-0148`
- **Tracking Issue:** `#228`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `3 files / ~50 lines`

## Technical Objective

Report `ruff` errors right after an agent edits a Python file under `apps/api/`, instead of at the end of the task. The check takes ~0.1-0.16 s. It never rewrites files and fails open. The script below was tried standalone (exit `0` on a clean file, `2` on a file with errors) but not yet registered in a real session. **One change is required:** it runs the `ruff` binary found next to the edited file, so editing a `.py` file in a downloaded repository would execute that repository's binary. Run it only when the resolved `apps/api` is `<CLAUDE_PROJECT_DIR>/apps/api` or `<CLAUDE_PROJECT_DIR>/.claude/worktrees/<name>/apps/api`; otherwise exit `0`.

```js
#!/usr/bin/env node
/** Claude Code PostToolUse hook: ruff check on the edited apps/api Python file. Fails open. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

try {
  const { tool_input: input } = JSON.parse(fs.readFileSync(0, 'utf8'));
  const file = path.resolve(input?.file_path ?? '');
  // Derive the checkout from the file, so edits inside worktrees use their own .venv.
  const api = file.replace(/\\/g, '/').match(/^(.*\/apps\/api)\/.+\.py$/i)?.[1];
  const ruff = ['Scripts/ruff.exe', 'bin/ruff'].map((p) => `${api}/.venv/${p}`).find((p) => fs.existsSync(p));
  if (api && ruff) {
    // cwd must be apps/api: from the repo root ruff reports false I001 errors.
    // F401 is skipped: an import is often added one edit before its first use.
    const r = spawnSync(ruff, ['check', '--quiet', '--output-format=concise', '--extend-ignore=F401', file], {
      cwd: api, encoding: 'utf8', timeout: 5000,
    });
    if (r.status === 1) {
      process.stderr.write(`ruff:\n${r.stdout.split('\n').slice(0, 15).join('\n')}`);
      process.exitCode = 2;
    }
  }
} catch {
  // Fail open: `uv run ruff check` and CI still cover this.
}
```

## File Scope

- **Files to read before starting:** `.claude/settings.json` (lines 1-32), `scripts/agent-audit/hook-subagent-stop-log.test.mjs` (lines 1-60, test style)
- **Files to create / modify:** `scripts/agent-audit/hook-post-edit-lint.mjs`, `scripts/agent-audit/hook-post-edit-lint.test.mjs`, `.claude/settings.json`
- **Files NOT to touch:** `.agents/hooks.json` (Antigravity keeps the end-of-task checks), `apps/api/**`, `docs/operations/harness/claude-code.md` (`TASK-0152`)

## Execution Plan

1. Add the script and tests that need no installed `ruff`, because the CI `scripts` job has none: malformed JSON, a missing `file_path`, a file outside `apps/api/`, a non-Python file, a missing `.venv`, a missing `CLAUDE_PROJECT_DIR`, and an outside tree that ships its own fake `ruff` (it must not run) all exit `0` silently. Cover the failing-file case with a real `ruff` only when `apps/api/.venv` exists, and report the skip otherwise.
2. Register it in `.claude/settings.json` under `hooks.PostToolUse` with matcher `Edit|Write`, command `node`, args `["${CLAUDE_PROJECT_DIR}/scripts/agent-audit/hook-post-edit-lint.mjs"]`, and `timeout: 10`.
3. Try it in a live session: introduce a `ruff` error in a file under `apps/api/`, confirm that the message reaches the agent, then undo the edit.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/`, `node scripts/verify-governance.mjs`, and the live check.
- **Expected verification outcomes:** all pass; the live check shows at most 15 lines of `ruff` output; an edit under `apps/mobile/` prints nothing.

## Security and Data Impact

- **Data / Auth / Storage:** none. The user approved the `.claude/settings.json` change on `2026-12-24`. If the harness blocks it, stop and give the user the exact JSON; never bypass the block.
- **Dependencies introduced:** `none` (uses the `ruff` already installed in `apps/api/.venv`)

## Risks and Rollback

- **Known risks:** noise in the middle of a multi-step edit; `F401` is ignored for that reason.
- **Rollback strategy:** remove the `PostToolUse` entry.

## Review

- [x] Independent review verdict: `PASS` — no `Must fix` or `Should fix` findings.
- [x] Live check in a new session: `PASS` — after an edit under `apps/api/`, the `ruff` errors `F821` and `I001` reached the agent in 3 lines of output.
- [ ] Not performed: an edit under `apps/mobile/` prints nothing. That area has no `.py` file to edit.
