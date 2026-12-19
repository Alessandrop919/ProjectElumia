import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decide } from './hook-agent-require-model.mjs';

const HOOK = fileURLToPath(new URL('./hook-agent-require-model.mjs', import.meta.url));

const agent = (tool_input) => ({ hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input });

function runHook(stdin, script = HOOK) {
  return spawnSync(process.execPath, [script], { input: stdin, encoding: 'utf8' });
}

test('denies an Agent call with no model', () => {
  const d = decide(agent({ subagent_type: 'independent-reviewer', prompt: 'x' }));
  assert.equal(d.decision, 'deny');
  assert.match(d.reason, /Rule 8/);
  assert.match(d.reason, /docs\/operations\/harness\/claude-code\.md/);
});

test('denies an Agent call with a blank or non-string model', () => {
  for (const model of ['', '   ', null, 42]) {
    assert.equal(
      decide(agent({ subagent_type: 'general-purpose', model, effort: 'medium' })).decision,
      'deny',
      JSON.stringify(model),
    );
  }
});

test('denies an Agent call with no subagent_type and no model', () => {
  assert.equal(decide(agent({ prompt: 'x' })).decision, 'deny');
  assert.equal(decide(agent(undefined)).decision, 'deny');
});

test('allows fork without model or effort', () => {
  assert.equal(decide(agent({ subagent_type: 'fork', prompt: 'x' })).decision, 'allow');
});

test('denies an Agent call with missing, blank, or invalid effort', () => {
  for (const effort of [undefined, '', '   ', 'max', 'HIGH', ' high ', null, 42]) {
    const d = decide(agent({ subagent_type: 'independent-reviewer', model: 'sonnet', effort }));
    assert.equal(d.decision, 'deny', JSON.stringify(effort) ?? 'undefined');
    assert.match(d.reason, /effort/i);
    assert.match(d.reason, /docs\/operations\/harness\/claude-code\.md/);
  }
});

test('allows standard and opus Agent calls with low or medium effort', () => {
  for (const [model, effort] of [
    ['sonnet', 'medium'],
    ['haiku', 'low'],
    ['opus', 'medium'],
    ['opus', 'low'],
    ['claude-opus-5-5', 'medium'],
    ['sonnet', 'high'],
  ]) {
    assert.equal(
      decide(agent({ subagent_type: 'independent-reviewer', model, effort })).decision,
      'allow',
      `${model}/${effort}`,
    );
  }
});

test('asks confirmation for opus or claude-opus* (case-insensitive) with high effort', () => {
  for (const model of ['opus', 'Opus', ' opus ', 'claude-opus-5-5', 'CLAUDE-OPUS-4-7', 'claude-opus']) {
    const d = decide(agent({ subagent_type: 'area-implementer', model, effort: 'high' }));
    assert.equal(d.decision, 'ask', model);
    assert.match(d.reason, /high.*Effort Exceptions/i);
    assert.match(d.reason, /docs\/operations\/harness\/claude-code\.md/);
  }
});

test('allows any other tool', () => {
  assert.equal(decide({ tool_name: 'Bash', tool_input: { command: 'ls' } }).decision, 'allow');
  assert.equal(decide({ tool_name: 'Task', tool_input: {} }).decision, 'allow');
});

test('script: missing model prints a deny decision on stdout, exit 0', () => {
  const r = runHook(JSON.stringify(agent({ subagent_type: 'independent-reviewer', prompt: 'secret prompt' })));
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, 'PreToolUse');
  assert.equal(out.permissionDecision, 'deny');
  assert.match(out.permissionDecisionReason, /Rule 8/);
  assert.ok(!r.stdout.includes('secret prompt') && !r.stderr.includes('secret prompt'));
});

test('script: invalid effort prints a deny decision on stdout without leaking prompt', () => {
  const r = runHook(
    JSON.stringify(agent({ subagent_type: 'area-implementer', model: 'opus', effort: 'max', prompt: 'secret prompt' })),
  );
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, 'PreToolUse');
  assert.equal(out.permissionDecision, 'deny');
  assert.match(out.permissionDecisionReason, /docs\/operations\/harness\/claude-code\.md/);
  assert.ok(!r.stdout.includes('secret prompt') && !r.stderr.includes('secret prompt'));
});

test('script: opus + high prints an ask decision on stdout without leaking prompt', () => {
  for (const model of ['opus', 'claude-opus-5-5']) {
    const r = runHook(
      JSON.stringify(agent({ subagent_type: 'area-implementer', model, effort: 'high', prompt: 'secret prompt' })),
    );
    assert.equal(r.status, 0, model);
    const out = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(out.hookEventName, 'PreToolUse');
    assert.equal(out.permissionDecision, 'ask');
    assert.match(out.permissionDecisionReason, /high.*Effort Exceptions/i);
    assert.match(out.permissionDecisionReason, /docs\/operations\/harness\/claude-code\.md/);
    assert.ok(!r.stdout.includes('secret prompt') && !r.stderr.includes('secret prompt'));
  }
});

test('script: allowed calls are silent (no stdout, exit 0)', () => {
  for (const payload of [
    agent({ subagent_type: 'general-purpose', model: 'opus', effort: 'medium' }),
    agent({ subagent_type: 'general-purpose', model: 'sonnet', effort: 'medium' }),
    agent({ subagent_type: 'fork' }),
    { tool_name: 'Read', tool_input: { file_path: 'x' } },
  ]) {
    const r = runHook(JSON.stringify(payload));
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
  }
});

test('script: malformed or empty stdin is allowed with a stderr warning', () => {
  for (const stdin of ['{not json', '', 'null', '"str"']) {
    const r = runHook(stdin);
    assert.equal(r.status, 0, `stdin=${JSON.stringify(stdin)}`);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /warning/i);
  }
});

test('script still decides when its path uses forward slashes (Windows hook paths)', () => {
  const r = runHook(JSON.stringify(agent({ prompt: 'x' })), HOOK.replace(/\\/g, '/'));
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');
});
