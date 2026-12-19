#!/usr/bin/env node
/**
 * Claude Code `PreToolUse` Hook — Require Explicit `model` & `effort` on `Agent` Delegations
 *
 * Registered in `.claude/settings.json` (matcher `Agent`). Enforces MODEL_ROUTING.md
 * Rule 8 and the `high` Effort Exceptions in `docs/operations/harness/claude-code.md`:
 * - Non-`fork` `Agent` calls must pass a non-blank `tool_input.model` and an explicit
 *   `tool_input.effort` in `{"low", "medium", "high"}`; otherwise denied.
 * - `opus` / `claude-opus*` (case-insensitive) with `effort: "high"` prompts for human
 *   confirmation (`permissionDecision: "ask"`).
 *
 * Guarantees:
 * - Deny / Ask: stdout JSON `hookSpecificOutput.permissionDecision` with the reason, exit 0.
 * - Allow (valid non-exception call, `subagent_type: "fork"`, or any other tool): no output, exit 0.
 * - Fails OPEN (unlike the reviewer Bash hook): an unreadable payload is allowed with a
 *   warning on stderr, so a hook bug never blocks all delegation.
 * - Metadata only: prompts and other tool input are never logged or echoed.
 * - Zero external dependencies (Node built-ins only).
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const DENY_REASON =
  'Blocked by MODEL_ROUTING.md Rule 8: every Agent delegation must set an explicit `model` ' +
  '(see docs/operations/harness/claude-code.md). Retry the same call with `model` set to the tier you chose.';

const DENY_EFFORT_REASON =
  'Blocked: every Agent delegation must set an explicit `effort` in `low`, `medium`, or `high` ' +
  '(see docs/operations/harness/claude-code.md). Retry the same call with a valid `effort`.';

const ASK_OPUS_HIGH_REASON =
  'Confirm `opus` + `high` effort: `docs/operations/harness/claude-code.md` restricts `opus` with ' +
  '`effort: "high"` to the `high` Effort Exceptions (irreversible or destructive migrations on existing data, ' +
  'or retrying after an `opus`/`medium` subagent failed a well-specified task). Ordinary RLS, Auth, and ' +
  'permission changes stay at `medium`.';

const ALLOWED_EFFORTS = new Set(['low', 'medium', 'high']);

/** Pure decision for a PreToolUse payload: `{ decision: 'allow' | 'deny' | 'ask', reason? }`. */
export function decide(payload) {
  if (payload?.tool_name !== 'Agent') return { decision: 'allow' };
  const input = payload.tool_input;
  if (input?.subagent_type === 'fork') return { decision: 'allow' };
  const model = input?.model;
  if (typeof model !== 'string' || model.trim() === '') return { decision: 'deny', reason: DENY_REASON };
  const effort = input?.effort;
  if (typeof effort !== 'string' || !ALLOWED_EFFORTS.has(effort)) {
    return { decision: 'deny', reason: DENY_EFFORT_REASON };
  }
  const normalizedModel = model.trim().toLowerCase();
  if ((normalizedModel === 'opus' || normalizedModel.startsWith('claude-opus')) && effort === 'high') {
    return { decision: 'ask', reason: ASK_OPUS_HIGH_REASON };
  }
  return { decision: 'allow' };
}

function main() {
  let payload;
  try {
    payload = JSON.parse(fs.readFileSync(0, 'utf8'));
    if (!payload || typeof payload !== 'object') throw new Error('payload is not a JSON object');
  } catch (err) {
    process.stderr.write(`hook-agent-require-model warning: unreadable hook input, allowing (${err?.message ?? String(err)})\n`);
    return;
  }
  const { decision, reason } = decide(payload);
  if (decision === 'deny' || decision === 'ask') {
    process.stdout.write(
      `${JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: decision,
          permissionDecisionReason: reason,
        },
      })}\n`,
    );
  }
}

// Run as a script unless imported (tests); compared by file name so Windows path forms still match.
const SCRIPT_NAME = path.basename(fileURLToPath(import.meta.url)).toLowerCase();
if (path.basename(process.argv[1] ?? '').toLowerCase() === SCRIPT_NAME) {
  try {
    main();
  } catch (err) {
    process.stderr.write(`hook-agent-require-model warning: ${err?.message ?? String(err)}\n`);
  }
}
