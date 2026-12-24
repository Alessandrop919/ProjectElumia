import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkCommand, decide } from './hook-reviewer-readonly-bash.mjs';

const HOOK = fileURLToPath(new URL('./hook-reviewer-readonly-bash.mjs', import.meta.url));

const bash = (command) => ({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });

const ALLOWED = [
  'git diff',
  'git diff -- path',
  'git diff -- apps/api/main.py docs/INDEX.md',
  'git diff --cached --stat',
  'git diff HEAD~1..HEAD -- scripts/task-sync.mjs',
  'git diff main...HEAD --name-status',
  'git diff -U5 --no-ext-diff',
  'git show HEAD:file',
  'git show HEAD:scripts/task-sync.mjs',
  'git show --stat fee3cd4',
  'git status --short',
  'git status --porcelain=v1 --branch',
  'git log --oneline -5',
  'git log -n 3 --format=%h:%s',
  'git log --max-count=10 --since=2.weeks -- docs/',
  '  git   diff  ',
  'git diff HEAD~1..HEAD',
  'git log main...HEAD',
  'git log HEAD..',
  'git diff -- .env.example',
  'git diff -- apps/api/.ENV.Example',
  'git show :path',
  'git show :scripts/task-sync.mjs',
  'git log --format=%h:%an:%gs',
];

const DENIED = [
  ['git diff; rm x', 'semicolon chain'],
  ['git diff | sh', 'pipe'],
  ['git diff && git commit -m x', 'and-chain'],
  ['git diff || true', 'or-chain'],
  ['git diff & rm x', 'background'],
  ['git diff > f', 'redirect out'],
  ['git diff >> f', 'append redirect'],
  ['git diff < f', 'redirect in'],
  ['git diff $(rm x)', 'command substitution'],
  ['git diff ${HOME}', 'parameter expansion'],
  ['git diff $HOME', 'variable'],
  ['git diff `rm x`', 'backticks'],
  ['git diff\nrm x', 'LF-separated commands'],
  ['git diff\r\nrm x', 'CRLF-separated commands'],
  ['git diff\rrm x', 'CR'],
  ['git diff\trm', 'tab'],
  ['git diff (x)', 'parentheses'],
  ['git diff {a,b}', 'braces'],
  ['git diff "--output=f"', 'double quotes'],
  ["git diff '--output=f'", 'single quotes'],
  ['git diff --out\\put=f', 'backslash escape'],
  ['git diff *', 'glob'],
  ['git diff # comment', 'comment'],
  ['git diff ~/secret', 'tilde expansion'],
  ['git -c core.pager=sh diff', 'global -c'],
  ['git -C .. diff', 'global -C'],
  ['git --git-dir=/tmp/x diff', 'global --git-dir'],
  ['git --work-tree=/ diff', 'global --work-tree'],
  ['git --exec-path=/tmp diff', 'global --exec-path'],
  ['git -p diff', 'global paginate'],
  ['git diff --output=f', 'output option'],
  ['git diff --output f', 'output option, separate value'],
  ['git diff --outp=f', 'abbreviated output option'],
  ['git show --output=f HEAD', 'show output'],
  ['git log --output=f', 'log output'],
  ['git diff --ext-diff', 'external diff driver'],
  ['git diff --textconv', 'textconv'],
  ['git diff --no-index /etc/passwd x', 'no-index reads files outside the repo'],
  ['git log --exec=sh', 'exec-style option'],
  ['git log --show-signature', 'runs gpg'],
  ['git diff -O/etc/passwd', 'orderfile'],
  ['git log --format=x -- a --output=f', 'output hidden after valid option'],
  ['git log -n', 'missing -n value'],
  ['git log -n x', 'non-numeric -n value'],
  ['git diff C:/Windows/win.ini .gitignore', 'implicit no-index, Windows absolute path'],
  ['git diff --stat C:/Windows/win.ini .gitignore', 'implicit no-index with --stat'],
  ['git diff c:x .gitignore', 'drive-relative path'],
  ['git diff /etc/passwd x', 'implicit no-index, POSIX absolute path'],
  ['git diff ../x .env', 'parent directory and .env'],
  ['git diff --stat ../../x y', 'nested parent directory'],
  ['git diff a/../../x y', 'parent segment inside path'],
  ['git diff ..', 'bare parent directory'],
  ['git show HEAD:../x', 'parent directory in rev:path'],
  ['git show HEAD:/etc/passwd', 'absolute path in rev:path'],
  ['git diff -- C:/x', 'absolute path after --'],
  ['git diff -- ../x', 'parent directory after --'],
  ['git diff apps/api/.env', '.env file'],
  ['git diff -- .env.local', '.env.local file'],
  ['git show HEAD:apps/api/.env', '.env in rev:path'],
  ['git diff ::x .gitignore', 'Git for Windows drive prefix `::`'],
  ['git diff 1:x .gitignore', 'Git for Windows drive prefix `1:`'],
  ['git show @:x', 'Git for Windows drive prefix `@:`'],
  ['git show :0:path', 'index stage form: post-colon part `0:path` looks like a drive prefix'],
  ['git diff apps/api/.ENV', 'upper-case .env file'],
  ['git diff -- .Env.local', 'mixed-case .env.local file'],
  ['git log --format=%GG', 'gpg format placeholder'],
  ['git log --format=%+GG', 'gpg placeholder with + modifier'],
  ['git log --pretty=format:%h%-GS', 'gpg placeholder with - modifier'],
  ['git show --format=%+GK HEAD', 'gpg key placeholder with + modifier on show'],
  ['git log --pretty=format:%h%GS', 'gpg placeholder in pretty format'],
  ['git show --format=%GK HEAD', 'gpg key placeholder on show'],
  ['git checkout main', 'checkout'],
  ['git commit -m x', 'commit'],
  ['git push', 'push'],
  ['git stash', 'stash'],
  ['git branch -D x', 'branch'],
  ['git config core.pager sh', 'config'],
  ['git', 'bare git'],
  ['git diffx', 'unknown subcommand'],
  ['npx something', 'npx'],
  ['rm -rf .', 'rm'],
  ['FOO=1 git diff', 'env prefix'],
  ['/usr/bin/git diff', 'absolute git path'],
  ['git.exe diff', 'git.exe'],
  ['', 'empty'],
  ['   ', 'whitespace only'],
];

for (const command of ALLOWED) {
  test(`checkCommand allows ${JSON.stringify(command)}`, () => {
    assert.equal(checkCommand(command), null);
    assert.equal(decide(bash(command)).decision, 'allow');
  });
}

for (const [command, label] of DENIED) {
  test(`checkCommand denies ${label}: ${JSON.stringify(command)}`, () => {
    assert.equal(typeof checkCommand(command), 'string');
    const d = decide(bash(command));
    assert.equal(d.decision, 'deny');
    assert.ok(d.reason.length > 0);
  });
}

test('checkCommand denies an over-long command', () => {
  assert.equal(typeof checkCommand(`git log ${'-- a '.repeat(1000)}`), 'string');
});

test('decide fails closed on malformed payloads', () => {
  for (const payload of [
    null,
    undefined,
    'git diff',
    {},
    { tool_name: 'Bash' },
    { tool_name: 'Bash', tool_input: {} },
    { tool_name: 'Bash', tool_input: { command: 42 } },
    { tool_name: 'Bash', tool_input: null },
    { tool_name: 'Read', tool_input: { command: 'git diff' } },
    { tool_name: 'PowerShell', tool_input: { command: 'git diff' } },
    { hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'git diff' } },
  ]) {
    assert.equal(decide(payload).decision, 'deny', JSON.stringify(payload));
  }
});

function runHook(stdin, script = HOOK) {
  return spawnSync(process.execPath, [script], { input: stdin, encoding: 'utf8' });
}

test('script still decides when its path uses forward slashes (Windows hook paths)', () => {
  const r = runHook(JSON.stringify(bash('git checkout main')), HOOK.replace(/\\/g, '/'));
  assert.equal(r.status, 2);
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');
});

test('script allows an allowlisted command via stdin JSON (exit 0, allow decision)', () => {
  const r = runHook(JSON.stringify(bash('git diff --stat')));
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(out.hookSpecificOutput.permissionDecision, 'allow');
});

test('script denies a chained command via stdin JSON (exit 2, deny decision, stderr reason)', () => {
  const r = runHook(JSON.stringify(bash('git diff && git commit -m x')));
  assert.equal(r.status, 2);
  const out = JSON.parse(r.stdout);
  assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /read-only/i);
  assert.match(r.stderr, /read-only/i);
});

test('script fails closed on invalid JSON and on empty stdin', () => {
  for (const stdin of ['{not json', '']) {
    const r = runHook(stdin);
    assert.equal(r.status, 2, `stdin=${JSON.stringify(stdin)}`);
    assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');
  }
});

// Fake absolute roots: `decide` is lexical and never touches the file system.
const WINDOWS = process.platform === 'win32';
const BASE = WINDOWS ? 'C:/work' : '/work';
const ROOT = `${BASE}/repo`;
const CWD_ROOT = `${BASE}/worktree`;

function decideIn(command, projectDir, cwd) {
  const saved = process.env.CLAUDE_PROJECT_DIR;
  if (projectDir === null) delete process.env.CLAUDE_PROJECT_DIR;
  else process.env.CLAUDE_PROJECT_DIR = projectDir;
  try {
    return decide({ ...bash(command), ...(cwd === null ? {} : { cwd }) }).decision;
  } finally {
    if (saved === undefined) delete process.env.CLAUDE_PROJECT_DIR;
    else process.env.CLAUDE_PROJECT_DIR = saved;
  }
}

test('decide allows `git -C <own checkout>` for CLAUDE_PROJECT_DIR or the payload cwd', () => {
  for (const command of [
    `git -C ${ROOT} diff --stat`,
    `git -C ${ROOT}/ diff --stat`,
    `git -C ${CWD_ROOT} status --short`,
    `git -C ${CWD_ROOT}/ log --oneline -5`,
  ]) {
    assert.equal(decideIn(command, ROOT, CWD_ROOT), 'allow', command);
  }
});

test('decide ignores the drive-letter case on Windows', { skip: !WINDOWS }, () => {
  assert.equal(decideIn('git -C c:/work/repo diff --stat', ROOT, CWD_ROOT), 'allow');
});

const DENIED_OWN_ROOT = [
  [`git -C ${BASE}/other diff`, 'another directory'],
  [`git -C ${ROOT}/apps diff`, 'subfolder'],
  [`git -C ${BASE} diff`, 'parent'],
  [`git -C ${ROOT} push`, 'mutating subcommand'],
  [`git -C ${ROOT}`, 'no subcommand'],
  [`git -C ${ROOT} -C ${BASE}/other diff`, 'second -C'],
  [`git -C ${ROOT} -c core.pager=id log`, 'config after -C'],
  [`git -C ${ROOT} diff && git push`, 'chain'],
  [`git -C ${ROOT} diff -- ${BASE}/other/file`, 'absolute pathspec'],
  ['git -C . diff', 'relative path'],
  ['git -C ../repo diff', 'relative path with ..'],
  ['git -C $(id>pwned)/.. diff', 'substitution collapsing to the root'],
  [`git -C ${ROOT}/$(id)/.. diff`, 'substitution inside the root'],
  [`git -C ${ROOT}/\`id\`/.. diff`, 'backtick collapsing to the root'],
  [`git -C ${ROOT}/;id/.. diff`, 'separator collapsing to the root'],
  [`git -C ${ROOT}/apps/.. diff`, '.. segment'],
  [`git -C ${ROOT} diff ${'a'.repeat(1000)}`, 'over-long command'],
];

for (const [command, label] of DENIED_OWN_ROOT) {
  test(`decide denies git -C: ${label}`, () => {
    assert.equal(decideIn(command, ROOT, CWD_ROOT), 'deny');
  });
}

// No `..` here: only the whole-command character check can reject it before stripping.
test('decide denies git -C: metacharacter in a matching root', () => {
  assert.equal(decideIn(`git -C ${BASE}/a;id diff`, `${BASE}/a;id`, null), 'deny');
});

test('decide denies `git -C` without a known checkout', () => {
  assert.equal(decideIn(`git -C ${ROOT} diff`, null, null), 'deny');
});

test('decide denies a drive-less path on Windows', { skip: !WINDOWS }, () => {
  assert.equal(decideIn('git -C /work/repo diff', ROOT, CWD_ROOT), 'deny');
});
