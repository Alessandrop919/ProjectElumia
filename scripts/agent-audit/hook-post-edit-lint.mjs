#!/usr/bin/env node
/** Claude Code PostToolUse hook: ruff check on the edited apps/api Python file. Fails open. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// Runs a binary found near the edited file, so only the project and its worktrees qualify.
// realpath resolves links and junctions; win32 paths compare case-insensitively.
function isTrusted(api) {
  const rel = path.relative(fs.realpathSync.native(process.env.CLAUDE_PROJECT_DIR), api).replace(/\\/g, '/');
  return /^(\.claude\/worktrees\/[^/]+\/)?apps\/api$/.test(process.platform === 'win32' ? rel.toLowerCase() : rel);
}

try {
  const { tool_input: input } = JSON.parse(fs.readFileSync(0, 'utf8'));
  // path.resolve also collapses `..` segments before any check.
  const file = path.resolve(input?.file_path ?? '');
  // Derive the checkout from the file, so edits inside worktrees use their own .venv.
  const found = file.replace(/\\/g, '/').match(/^(.*\/apps\/api)\/.+\.py$/i)?.[1];
  const api = found && process.env.CLAUDE_PROJECT_DIR ? fs.realpathSync.native(found) : undefined;
  if (api && isTrusted(api)) {
    const ruff = ['Scripts/ruff.exe', 'bin/ruff'].map((p) => `${api}/.venv/${p}`).find((p) => fs.existsSync(p));
    if (ruff) {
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
  }
} catch {
  // Fail open: `uv run ruff check` and CI still cover this.
}
