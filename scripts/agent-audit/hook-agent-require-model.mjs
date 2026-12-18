#!/usr/bin/env node
/**
 * Claude Code `PreToolUse` Hook — Require an Explicit `model` on `Agent` Delegations
 *
 * Registered in `.claude/settings.json` (matcher `Agent`). Enforces MODEL_ROUTING.md
 * Rule 8 mechanically: an `Agent` call without a non-blank `tool_input.model` is denied
 * so the caller retries with a model.
 *
 * Guarantees:
 * - Deny: stdout JSON `hookSpecificOutput.permissionDecision: "deny"` with the reason, exit 0.
 * - Allow (model present, `subagent_type: "fork"`, or any other tool): no output, exit 0.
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

/** Pure decision for a PreToolUse payload: `{ decision: 'allow' | 'deny', reason? }`. */
export function decide(payload) {
  if (payload?.tool_name !== 'Agent') return { decision: 'allow' };
  const input = payload.tool_input;
  if (input?.subagent_type === 'fork') return { decision: 'allow' };
  const model = input?.model;
  if (typeof model === 'string' && model.trim() !== '') return { decision: 'allow' };
  return { decision: 'deny', reason: DENY_REASON };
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
  if (decision === 'deny') {
    process.stdout.write(
      `${JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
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
