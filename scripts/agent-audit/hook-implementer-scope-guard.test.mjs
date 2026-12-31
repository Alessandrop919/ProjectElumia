import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkCommand, checkFileAccess, decide } from './hook-implementer-scope-guard.mjs';

const HOOK = fileURLToPath(new URL('./hook-implementer-scope-guard.mjs', import.meta.url));
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]+$/, '');

const bash = (command) => ({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
const pwsh = (command) => ({ hook_event_name: 'PreToolUse', tool_name: 'PowerShell', tool_input: { command } });
const fileTool = (tool_name, file_path, cwd = REPO_ROOT) => ({
  hook_event_name: 'PreToolUse',
  tool_name,
  cwd,
  tool_input: tool_name === 'NotebookEdit' ? { notebook_path: file_path } : { file_path },
});

const ALLOWED_COMMANDS = [
  'git status',
  'git status --short',
  'git diff --stat',
  'git diff HEAD~1..HEAD -- apps/api/main.py',
  'git log --oneline -5',
  'git show HEAD:scripts/task-sync.mjs',
  'git branch --show-current',
  'git branch -a',
  'git merge-base main HEAD',
  'npx jest -t "commit"',
  "npx jest -t 'git commit'",
  'npx --no-install tsc --noEmit',
  'uv run pytest -rs',
  'pnpm --filter mobile typecheck',
  'node --test scripts/',
  'node -e "console.log(\'git push\')"',
  "echo 'git commit -m test'",
  'git diff | grep -i commit',
  'git status && uv run pytest -rs',
  'git status;',
];

const DENIED_COMMANDS = [
  ['git commit -m "feat: x"', 'plain git commit'],
  ['git push origin feat/x', 'plain git push'],
  ['git switch main', 'plain git switch'],
  ['git checkout -b feat/x', 'plain git checkout'],
  ['git merge main', 'plain git merge'],
  ['git rebase origin/main', 'plain git rebase'],
  ['git reset --hard HEAD~1', 'plain git reset'],
  ['git branch -d feat/x', 'git branch -d'],
  ['git branch -D feat/x', 'git branch -D'],
  ['git branch -m old new', 'git branch -m'],
  ['git branch -M old new', 'git branch -M'],
  ['git branch --delete feat/x', 'git branch --delete'],
  ['git branch --move old new', 'git branch --move'],
  ['git tag v1.0.0', 'git tag'],
  ['gh pr create --fill', 'gh pr create'],
  ['gh pr view 122', 'gh pr view'],
  ['gh pr merge 122 --merge --delete-branch', 'gh pr merge'],
  ['gh -R owner/repo pr merge 122 --merge --delete-branch', 'gh -R pr merge'],
  ['gh --repo owner/repo pr merge 122', 'gh --repo pr merge'],
  ['gh --repo=owner/repo pr merge 122', 'gh --repo= pr merge'],
  ['gh -Rowner/repo pr merge 122', 'gh -R<val> pr merge'],
  ['gh -h github.com -R owner/repo issue comment 122 --body hi', 'gh -h -R issue comment'],
  ['gh issue comment 122 --body hi', 'gh issue comment'],
  ['gh project item-list 1', 'gh project item-list'],
  ['git -C . commit -m "x"', 'git -C . commit'],
  ['git -C apps/api push', 'git -C <dir> push'],
  ['git --git-dir=/tmp/repo --no-pager switch main', 'git global flags before switch'],
  ['git -c user.name=a reset --soft HEAD~1', 'git -c before reset'],
  ['git status && git commit -m x', 'chained with &&'],
  ['git status; gh pr create --fill', 'chained with ;'],
  ['git status || git push', 'chained with ||'],
  ['echo x | git commit --amend', 'piped command'],
  ['git status\ngit switch main', 'LF-separated commands'],
  ['git status\r\ngit checkout main', 'CRLF-separated commands'],
  ['echo $(git commit -m x)', 'command substitution'],
  ['echo "hi $(git push)"', 'command substitution in double quotes'],
  ['echo `git reset --hard`', 'backtick command substitution'],
  ['bash -c "git commit -m x"', 'bash -c wrapper'],
  ['sh -ce "git push"', 'sh -ce combined flags'],
  ['bash -c -e "git push"', 'bash -c -e trailing flag'],
  ['pwsh -Command "git push"', 'pwsh -Command wrapper'],
  ['pwsh -Command git push', 'pwsh -Command multi-token'],
  ['powershell -c git commit -m x', 'powershell -c multi-token'],
  ['cmd /c git push', 'cmd /c multi-token'],
  ['git \\\ncommit -m x', 'LF line continuation'],
  ['git \\\r\npush', 'CRLF line continuation'],
  ['FOO=1 env BAR=2 git commit -m x', 'env prefix'],
  ['env -S "git push"', 'env -S wrapper'],
  ['env --split-string="git commit -m x"', 'env --split-string= wrapper'],
  ['exec -a foo git push', 'exec -a wrapper'],
  ['/usr/bin/git push', 'absolute git path'],
  ['git.exe commit -m x', 'git.exe'],
  ['g\\it commit -m x', 'backslash-escaped git'],
  ['', 'empty command'],
  ['   ', 'whitespace only'],
  ['echo "unclosed', 'unclosed quote'],
];

for (const command of ALLOWED_COMMANDS) {
  test(`checkCommand allows ${JSON.stringify(command)}`, () => {
    assert.equal(checkCommand(command), null);
    assert.equal(decide(bash(command)).decision, 'allow');
  });
}

for (const [command, label] of DENIED_COMMANDS) {
  test(`checkCommand denies ${label}: ${JSON.stringify(command)}`, () => {
    assert.equal(typeof checkCommand(command), 'string');
    const d = decide(bash(command));
    assert.equal(d.decision, 'deny');
    assert.ok(d.reason.length > 0);
  });
}

test('PowerShell commands allow Windows paths and block Git/gh mutations', () => {
  assert.equal(decide(pwsh('node scripts\\agent-audit\\hook-implementer-scope-guard.mjs')).decision, 'allow');
  assert.equal(decide(pwsh('npx jest -t "commit"')).decision, 'allow');
  assert.equal(decide(pwsh('git -C apps\\api commit -m "x"')).decision, 'deny');
  assert.equal(decide(pwsh('& "C:\\Program Files\\Git\\bin\\git.exe" push')).decision, 'deny');
  assert.equal(decide(pwsh('git status; gh pr create')).decision, 'deny');
  assert.equal(decide(pwsh('git `\npush')).decision, 'deny');
  assert.equal(decide(pwsh('git `\r\npush')).decision, 'deny');
});

// Apostrophe, unbalanced backtick/parentheses, and Git text: all literal in a quoted heredoc.
const HEREDOC_BODY = "it's a `tick ((\ngit commit -m x\ngit push";

const ALLOWED_HEREDOCS = [
  ['cd + cat > f', `cd apps/api && cat > f.md <<'EOF'\n${HEREDOC_BODY}\nEOF`],
  ['cat >> f', `cat >> f.md <<'EOF'\n${HEREDOC_BODY}\nEOF\n`],
  ['cd + python -', `cd "/c/my dir" && python - <<'EOF'\n${HEREDOC_BODY}\nEOF`],
  ['cd ; python3 - with redirects', `cd 'a b'; python3 - <<'EOF' > out.txt 2>&1\n${HEREDOC_BODY}\nEOF`],
  ['node -', `node - <<'EOF'\n${HEREDOC_BODY}\nEOF`],
  ['tee with a redirect touching the delimiter', `tee a.md <<'EOF'>/dev/null\n${HEREDOC_BODY}\nEOF`],
  ['double-quoted delimiter', `cat > f.md <<"EOF"\n${HEREDOC_BODY}\nEOF`],
  ['<<- with a tab-indented delimiter', `cat > f.md <<-'EOF'\n\t${HEREDOC_BODY}\n\t\tEOF`],
  ['safe command after the delimiter', `cat > f.md <<'EOF'\n${HEREDOC_BODY}\nEOF\ngit status --short`],
];

for (const [label, command] of ALLOWED_HEREDOCS) {
  test(`checkCommand allows quoted heredoc: ${label}`, () => {
    assert.equal(checkCommand(command), null);
    assert.equal(decide(bash(command)).decision, 'allow');
  });
}

const HEREDOC_PUSH = "<<'EOF'\ngit push\nEOF";

const DENIED_HEREDOCS = [
  ['bash -c "$(cat ...)"', `bash -c "$(cat ${HEREDOC_PUSH}\n)"`],
  ['eval "$(cat ...)"', `eval "$(cat ${HEREDOC_PUSH}\n)"`],
  ['backtick substitution', `eval \`cat ${HEREDOC_PUSH}\n\``],
  ['nested bash -c', `bash -c "cat ${HEREDOC_PUSH}"`],
  ['nested bash -c feeding a shell', `bash -c "bash ${HEREDOC_PUSH}"`],
  ['source /dev/stdin', `source /dev/stdin ${HEREDOC_PUSH}`],
  ['. /dev/stdin', `. /dev/stdin ${HEREDOC_PUSH}`],
  ['bash', `bash ${HEREDOC_PUSH}`],
  ['cd && bash', `cd apps/api && bash ${HEREDOC_PUSH}`],
  ['env bash', `env bash ${HEREDOC_PUSH}`],
  ['"$SHELL"', `"$SHELL" ${HEREDOC_PUSH}`],
  ['cmd', `cmd ${HEREDOC_PUSH}`],
  ['path as command name', `./cat ${HEREDOC_PUSH}`],
  ['assignment prefix', `PATH=. cat ${HEREDOC_PUSH}`],
  ['pipe to sh', "cat <<'EOF' | sh\ngit push\nEOF"],
  ['pipe continued after the delimiter', "cat <<'EOF' |\ngit push\nEOF\nbash"],
  ['subshell on one line', "(cat <<'EOF'\ngit push\nEOF\n) | bash"],
  ['subshell opened on an earlier line', "(\ncat <<'EOF'\ngit push\nEOF\n) | bash"],
  ['group on one line', "{ cat <<'EOF'\ngit push\nEOF\n} | bash"],
  ['group opened on an earlier line', "{\ncat <<'EOF'\ngit push\nEOF\n} | bash"],
  ['while loop', "while read -r x; do\ncat <<'EOF'\ngit push\nEOF\ndone | bash"],
  ['if block', "if true; then\ncat <<'EOF'\ngit push\nEOF\nfi | bash"],
  ['earlier exec redirect', "exec > >(bash)\ncat <<'EOF'\ngit push\nEOF"],
  ['process substitution target', "cat <<'EOF' > >(bash)\ngit push\nEOF"],
  ['backslash-newline hiding a pipe', "cat <<'EOF' \\\n| bash\ngit push\nEOF"],
  ['delimiter with an unquoted suffix', "cat <<'EOF'X\nbody\nEOFX\ngit push\nEOF"],
  ['arithmetic shift', "((1<<'x'))\ngit push\nx"],
  ['comment before the heredoc', "cat # <<'EOF'\ngit push\nEOF"],
  ['quoted heredoc text', "cat \"<<'EOF'\"\ngit push\nEOF"],
  ['here-string', "cat <<<'EOF'\ngit push\nEOF"],
  ['two heredocs', "cat <<'A' <<'B'\nA\nB\ngit push\nA"],
  ['unquoted delimiter with substitution', 'cat <<EOF\n$(git push)\nEOF'],
  ['substitution on the opening line', "cat \"$(git push)\" <<'EOF'\nbody\nEOF"],
  ['git commit on the opening line', "git commit -F - <<'EOF'\nmsg\nEOF"],
  ['git push chained on the opening line', "cat <<'EOF' && git push\nbody\nEOF"],
  ['git push after the delimiter', "cat > f.md <<'EOF'\nbody\nEOF\ngit push"],
  ['git push after a tab-indented delimiter', "cat <<-'EOF'\nbody\n\tEOF\ngit push\nEOF"],
  ['missing closing delimiter', "cat > f.md <<'EOF'\ngit push"],
  ['closing delimiter with trailing space', "cat > f.md <<'EOF'\ngit push\nEOF "],
  ['tab-indented delimiter without <<-', "cat > f.md <<'EOF'\ngit push\n\tEOF"],
  ['carriage return in the command', "cat > f.md <<'EOF'\r\ngit push\r\nEOF"],
  ['interpreter with a script argument', "python run.py <<'EOF'\ngit push\nEOF"],
  ['interpreter with an extra argument', "node - x <<'EOF'\ngit push\nEOF"],
];

for (const [label, command] of DENIED_HEREDOCS) {
  test(`checkCommand denies heredoc: ${label}`, () => {
    assert.equal(typeof checkCommand(command), 'string');
    assert.equal(decide(bash(command)).decision, 'deny');
  });
}

test('PowerShell never skips heredoc-like bodies', () => {
  assert.equal(decide(pwsh(`cat ${HEREDOC_PUSH}`)).decision, 'deny');
});

test('heredoc opener matching stays fast on a long non-matching line', () => {
  const start = performance.now();
  checkCommand(`cat ${"a'b' ".repeat(20000)}| <<'EOF'\nx\nEOF`);
  assert.ok(performance.now() - start < 2000);
});

const ALLOWED_WRITES = [
  'apps/api/src/main.py',
  'apps\\mobile\\App.tsx',
  'docs/delivery/tasks/TASK-0080-root-implementer-scope-and-git-guard-hook.md',
  'scripts/agent-audit/hook-implementer-scope-guard.mjs',
  'apps/api/.env.example',
  'apps\\api\\.ENV.Example',
  './apps/api/../api/tests/test_main.py',
  `${REPO_ROOT}/apps/api/main.py`,
  `${REPO_ROOT.replace(/\//g, '\\')}\\apps\\api\\main.py`,
];

for (const filePath of ALLOWED_WRITES) {
  for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Read']) {
    test(`${tool} allows ${JSON.stringify(filePath)}`, () => {
      assert.equal(decide(fileTool(tool, filePath)).decision, 'allow');
    });
  }
}

const DENIED_WRITES = [
  ['docs/designs/DESIGN_SYSTEM.md', 'approved design doc'],
  ['docs\\designs\\DESIGN_SYSTEM.md', 'approved design doc with Windows backslashes'],
  ['./docs/product/PRODUCT_BRIEF.md', 'approved product brief with ./'],
  ['apps/api/../../docs/product/PRODUCT_BRIEF.md', 'approved product brief via ../'],
  ['docs/requirements/user-stories/US-0001.md', 'approved requirements doc'],
  ['docs/architecture/adr/ADR-0001.md', 'approved architecture ADR'],
  ['CLAUDE.md', 'root CLAUDE.md'],
  ['CLAUDE.md.', 'root CLAUDE.md with trailing dot'],
  ['CLAUDE.md ', 'root CLAUDE.md with trailing space'],
  ['.claude/CLAUDE.md', '.claude/CLAUDE.md'],
  ['docs/designs./DESIGN_SYSTEM.md', 'design doc with trailing dot on directory'],
  ['docs/designs /DESIGN_SYSTEM.md', 'design doc with trailing space on directory'],
  [`${REPO_ROOT}/docs/designs/DESIGN_SYSTEM.md`, 'absolute path to design doc'],
  [`${REPO_ROOT.replace(/\//g, '\\')}\\docs\\product\\PRODUCT_BRIEF.md`, 'absolute Windows path to product brief'],
  ['../outside/file.txt', 'relative .. escape outside repo'],
  ['apps/../../outside/file.txt', 'nested .. escape outside repo'],
  ['C:\\Windows\\System32\\drivers\\etc\\hosts', 'absolute path outside repo'],
  ['/etc/passwd', 'POSIX absolute path outside repo'],
];

for (const [filePath, label] of DENIED_WRITES) {
  for (const tool of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
    test(`${tool} denies ${label}: ${JSON.stringify(filePath)}`, () => {
      assert.equal(decide(fileTool(tool, filePath)).decision, 'deny');
    });
  }
}

const ALLOWED_READS = [
  'docs/designs/DESIGN_SYSTEM.md',
  'docs/product/PRODUCT_BRIEF.md',
  'CLAUDE.md',
  '.claude/CLAUDE.md',
  'apps/api/.env.example',
  'apps\\api\\.env.example',
];

for (const filePath of ALLOWED_READS) {
  test(`Read allows ${JSON.stringify(filePath)}`, () => {
    assert.equal(decide(fileTool('Read', filePath)).decision, 'allow');
  });
}

const DENIED_SECRETS = [
  ['.env', 'root .env'],
  ['apps/api/.env', 'area .env'],
  ['apps/api/.env ', 'area .env with trailing space'],
  ['apps\\api\\.env', 'area .env with backslashes'],
  ['apps/api/.env.local', '.env.local'],
  ['.ENV.production', 'uppercase .ENV.production'],
  ['./apps/api/../api/.env', 'normalized .env'],
  ['supabase/signing_keys.json', 'supabase signing_keys.json'],
  ['supabase/signing_keys.json ', 'supabase signing_keys.json with trailing space'],
  ['supabase\\signing_keys.json', 'supabase signing_keys.json with backslashes'],
  ['supabase/.temp/pooler-url', 'supabase/.temp file'],
  ['supabase/.temp /pooler-url', 'supabase/.temp with trailing space'],
  ['supabase\\.temp\\db.json', 'supabase/.temp with backslashes'],
  ['../outside/.env', 'traversal outside repo'],
  [`${REPO_ROOT}/../outside.txt`, 'absolute .. traversal outside repo'],
];

for (const [filePath, label] of DENIED_SECRETS) {
  for (const tool of ['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit']) {
    test(`${tool} denies secret/traversal ${label}: ${JSON.stringify(filePath)}`, () => {
      assert.equal(decide(fileTool(tool, filePath)).decision, 'deny');
    });
  }
}

test('resolve works when cwd is a subdirectory of CLAUDE_PROJECT_DIR', () => {
  const prev = process.env.CLAUDE_PROJECT_DIR;
  process.env.CLAUDE_PROJECT_DIR = '/repo';
  try {
    assert.equal(checkFileAccess('Write', { file_path: '../mobile/App.tsx' }, '/repo/apps/api'), null);
    assert.equal(typeof checkFileAccess('Write', { file_path: '../../docs/product/PRODUCT_BRIEF.md' }, '/repo/apps/api'), 'string');
    assert.equal(typeof checkFileAccess('Read', { file_path: '../../../etc/passwd' }, '/repo/apps/api'), 'string');
    assert.equal(typeof checkFileAccess('Write', { file_path: 'escape.txt' }, '/tmp'), 'string');
    assert.equal(typeof checkFileAccess('Read', { file_path: 'pooler-url' }, '/other/supabase/.temp'), 'string');
  } finally {
    if (prev === undefined) delete process.env.CLAUDE_PROJECT_DIR;
    else process.env.CLAUDE_PROJECT_DIR = prev;
  }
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
    { tool_name: 'Write', tool_input: {} },
    { tool_name: 'Read', tool_input: { file_path: '' } },
    { tool_name: 'NotebookEdit', tool_input: {} },
    { tool_name: 'UnknownTool', tool_input: {} },
    { hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'git diff' } },
  ]) {
    assert.equal(decide(payload).decision, 'deny', JSON.stringify(payload));
  }
});

function runHook(stdin, script = HOOK) {
  return spawnSync(process.execPath, [script], { input: stdin, encoding: 'utf8' });
}

test('CLI subprocess allows valid area edit and verification command (exit 0)', () => {
  for (const payload of [
    bash('npx jest -t "commit"'),
    fileTool('Write', 'apps/api/main.py'),
    fileTool('Read', 'apps/api/.env.example'),
  ]) {
    const r = runHook(JSON.stringify(payload));
    assert.equal(r.status, 0);
    const out = JSON.parse(r.stdout);
    assert.equal(out.hookSpecificOutput.hookEventName, 'PreToolUse');
    assert.equal(out.hookSpecificOutput.permissionDecision, 'allow');
  }
});

test('CLI subprocess denies prohibited Git, doc write, and secret read (exit 2)', () => {
  for (const payload of [
    bash('git -C . commit -m x'),
    fileTool('Edit', 'docs/designs/DESIGN_SYSTEM.md'),
    fileTool('Read', 'apps/api/.env'),
  ]) {
    const r = runHook(JSON.stringify(payload), HOOK.replace(/\\/g, '/'));
    assert.equal(r.status, 2);
    const out = JSON.parse(r.stdout);
    assert.equal(out.hookSpecificOutput.permissionDecision, 'deny');
    assert.ok(r.stderr.length > 0);
  }
});

test('CLI subprocess fails closed on invalid JSON and empty stdin (exit 2)', () => {
  for (const stdin of ['{not json', '']) {
    const r = runHook(stdin);
    assert.equal(r.status, 2, `stdin=${JSON.stringify(stdin)}`);
    assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');
    assert.ok(r.stderr.length > 0);
  }
});
