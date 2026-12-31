#!/usr/bin/env node
/**
 * Claude Code `PreToolUse` Hook — Scope & Git Guard for `area-implementer`
 *
 * Declared in `.claude/agents/area-implementer.md` frontmatter
 * (matcher `Bash|PowerShell|Edit|Write|MultiEdit|NotebookEdit|Read`).
 * Enforces repository least-privilege and orchestrator-only Git delivery:
 * - Denies reading or writing `.env` / `.env.*` (except `.env.example`),
 *   `supabase/signing_keys.json`, `supabase/.temp/**`, and `..` traversal
 *   escaping the repository root.
 * - Denies writing (`Edit`, `Write`, `MultiEdit`, `NotebookEdit`) to approved
 *   spec/instruction paths (`docs/product/**`, `docs/requirements/**`,
 *   `docs/designs/**`, `docs/architecture/**`, `CLAUDE.md`, `.claude/CLAUDE.md`)
 *   or outside the repository root.
 * - Denies Git history/branch/remote/PR mutations (`git commit`, `push`,
 *   `switch`, `checkout`, `merge`, `rebase`, `reset`, `branch -d/-D/-m/-M`,
 *   `tag`, and `gh pr|issue|project *`) across chained segments, newlines,
 *   global flags (`git -C <dir> commit`), and nested shell invocations.
 *   Only a leading `cat|tee|python|python3|node` heredoc with a quoted
 *   delimiter has its body treated as data (see `dropQuotedHeredocBody`).
 * - Fails CLOSED (`exit 2` + `permissionDecision: "deny"`) on malformed JSON,
 *   missing `tool_input`, unrecognized tools, or unexpected errors.
 * - Zero external dependencies (Node built-ins only).
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const WRITE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const FILE_TOOLS = new Set(['Read', ...WRITE_TOOLS]);
const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);

const PROTECTED_WRITE_DIRS = [
  'docs/product',
  'docs/requirements',
  'docs/designs',
  'docs/architecture',
];

const PROTECTED_WRITE_FILES = new Set(['claude.md', '.claude/claude.md']);

const DENIED_GIT_SUBCOMMANDS = new Set([
  'commit',
  'push',
  'switch',
  'checkout',
  'merge',
  'rebase',
  'reset',
  'tag',
]);

// Git global options that consume the following token as their value.
const GIT_GLOBAL_VALUE_FLAGS = new Set([
  '-C',
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--super-prefix',
  '--attr-source',
  '--config-env',
]);

const DENIED_GH_SUBCOMMANDS = new Set(['pr', 'issue', 'project']);
const GH_GLOBAL_VALUE_FLAGS = new Set(['-R', '--repo', '-h', '--hostname']);

const ENV_VALUE_FLAGS = new Set(['-u', '--unset', '-C', '--chdir']);
const POSIX_SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ash', 'ksh']);
const POWERSHELL_SHELLS = new Set(['pwsh', 'powershell']);

const PARENT_TRAVERSAL_RE = /(^|[\\/])\.\.([\\/]|$)/;

/** Lexically normalize POSIX, Windows drive, or relative paths across `/` and `\`. */
function parseNormalizedPath(rawPath) {
  const slashed = rawPath.replace(/\\/g, '/');
  if (slashed.startsWith('//')) {
    return { type: 'unc', root: '//', segments: [] };
  }
  if (/^[A-Za-z]:(?:$|[^/])/.test(slashed)) {
    return { type: 'drive-relative', root: '', segments: [] };
  }

  let type = 'relative';
  let root = '';
  let rest = slashed;

  if (/^[A-Za-z]:\//.test(slashed)) {
    type = 'drive';
    root = `${slashed[0].toLowerCase()}:/`;
    rest = slashed.slice(3);
  } else if (slashed.startsWith('/')) {
    type = 'posix';
    root = '/';
    rest = slashed.slice(1);
  }

  const segments = [];
  for (const seg of rest.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (segments.length > 0 && segments[segments.length - 1] !== '..') {
        segments.pop();
      } else if (type === 'relative') {
        segments.push('..');
      }
    } else {
      segments.push(seg);
    }
  }

  return { type, root, segments };
}

function segmentsMatchPrefix(full, prefix, caseInsensitive) {
  if (full.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    const a = caseInsensitive ? full[i].toLowerCase() : full[i];
    const b = caseInsensitive ? prefix[i].toLowerCase() : prefix[i];
    if (a !== b) return false;
  }
  return true;
}

function resolveRepoRelative(rawPath, payloadCwd) {
  const target = parseNormalizedPath(rawPath);
  if (target.type === 'drive-relative' || target.type === 'unc') {
    return { error: `path \`${rawPath}\` uses an unsupported drive-relative or UNC prefix` };
  }

  const repoRootRaw =
    (typeof process.env.CLAUDE_PROJECT_DIR === 'string' && process.env.CLAUDE_PROJECT_DIR.trim()) ||
    (typeof payloadCwd === 'string' && payloadCwd.trim()) ||
    process.cwd();
  const baseDirRaw = (typeof payloadCwd === 'string' && payloadCwd.trim()) || repoRootRaw;

  const repo = parseNormalizedPath(repoRootRaw);
  const base = parseNormalizedPath(baseDirRaw);
  const caseInsensitive = repo.type === 'drive' || process.platform === 'win32';

  let resolved = target;
  if (target.type === 'relative') {
    const combined = [...base.segments];
    for (const seg of target.segments) {
      if (seg === '..') {
        if (combined.length > 0) {
          combined.pop();
        } else if (base.type === 'relative') {
          combined.push('..');
        }
      } else {
        combined.push(seg);
      }
    }
    resolved = { type: base.type, root: base.root, segments: combined };
  }

  const insideRepo =
    resolved.type === repo.type &&
    resolved.root === repo.root &&
    segmentsMatchPrefix(resolved.segments, repo.segments, caseInsensitive);

  if (!insideRepo) {
    return {
      escapedRepo: PARENT_TRAVERSAL_RE.test(rawPath),
      outsideRepo: true,
      relPath: null,
      fullSegments: resolved.segments,
    };
  }

  return {
    escapedRepo: false,
    outsideRepo: false,
    relPath: resolved.segments.slice(repo.segments.length).join('/'),
    fullSegments: resolved.segments,
  };
}

function normalizeSegmentForMatch(seg) {
  if (seg === '.' || seg === '..') return seg;
  return seg.toLowerCase().replace(/[. ]+$/, '');
}

function isProtectedSecretPath(relMatch, normFullSegments) {
  const baseName = normFullSegments[normFullSegments.length - 1] ?? '';
  if (baseName === '.env' || (baseName.startsWith('.env.') && baseName !== '.env.example')) {
    return '`.env` environment secrets files are blocked';
  }
  const fullLower = normFullSegments.join('/');
  const candidate = relMatch ?? fullLower;
  if (
    candidate === 'supabase/signing_keys.json' ||
    candidate.endsWith('/supabase/signing_keys.json')
  ) {
    return '`supabase/signing_keys.json` is blocked';
  }
  if (
    candidate === 'supabase/.temp' ||
    candidate.startsWith('supabase/.temp/') ||
    candidate.includes('/supabase/.temp/') ||
    candidate.endsWith('/supabase/.temp')
  ) {
    return '`supabase/.temp/**` is blocked';
  }
  return null;
}

/**
 * Validate `Read`, `Edit`, `Write`, `MultiEdit`, or `NotebookEdit` paths.
 * Returns `null` when allowed, otherwise a denial reason.
 */
export function checkFileAccess(toolName, toolInput, payloadCwd) {
  if (!FILE_TOOLS.has(toolName)) return `unsupported file tool \`${toolName}\``;
  if (!toolInput || typeof toolInput !== 'object') return 'tool_input is missing';

  const rawPath =
    toolName === 'NotebookEdit'
      ? (toolInput.notebook_path ?? toolInput.file_path)
      : toolInput.file_path;

  if (typeof rawPath !== 'string' || rawPath.trim() === '') {
    return `missing file path for \`${toolName}\``;
  }
  if (rawPath.includes('\0')) return 'path contains a NUL byte';

  const resolved = resolveRepoRelative(rawPath, payloadCwd);
  if (resolved.error) return resolved.error;
  if (resolved.escapedRepo) return `path \`${rawPath}\` traverses outside the repository root`;

  const relMatch =
    resolved.relPath === null
      ? null
      : resolved.relPath
          .split('/')
          .map(normalizeSegmentForMatch)
          .join('/');
  const normFullSegments = resolved.fullSegments.map(normalizeSegmentForMatch);
  const secretWhy = isProtectedSecretPath(relMatch, normFullSegments);
  if (secretWhy !== null) return secretWhy;

  if (WRITE_TOOLS.has(toolName)) {
    if (resolved.outsideRepo || relMatch === null) {
      return `writing outside the repository root (\`${rawPath}\`) is blocked`;
    }
    if (PROTECTED_WRITE_FILES.has(relMatch)) {
      return `writing to \`${resolved.relPath}\` is blocked for area-implementer`;
    }
    for (const dir of PROTECTED_WRITE_DIRS) {
      if (relMatch === dir || relMatch.startsWith(`${dir}/`)) {
        return `writing inside approved specification directory \`${dir}/**\` is blocked for area-implementer`;
      }
    }
  }

  return null;
}

/** Extract `$(...)` inner text respecting nested parentheses, quotes, and escapes. */
function extractCommandSubstitution(command, openParenIdx, isPowerShell) {
  let depth = 1;
  let quote = null;
  let i = openParenIdx + 1;

  while (i < command.length) {
    const ch = command[i];
    if (quote === "'") {
      if (ch === "'") {
        if (isPowerShell && command[i + 1] === "'") {
          i += 2;
          continue;
        }
        quote = null;
      }
      i += 1;
      continue;
    }
    if (quote === '"') {
      const esc = isPowerShell ? '`' : '\\';
      if (ch === esc && i + 1 < command.length) {
        i += 2;
        continue;
      }
      if (ch === '"') quote = null;
      i += 1;
      continue;
    }

    const esc = isPowerShell ? '`' : '\\';
    if (ch === esc && i + 1 < command.length) {
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return { content: command.slice(openParenIdx + 1, i), endIdx: i };
    }
    i += 1;
  }
  return { error: 'command has an unclosed `$(...)` substitution' };
}

function extractBacktickSubstitution(command, startTickIdx) {
  let i = startTickIdx + 1;
  while (i < command.length) {
    const ch = command[i];
    if (ch === '\\' && i + 1 < command.length) {
      i += 2;
      continue;
    }
    if (ch === '`') {
      return { content: command.slice(startTickIdx + 1, i), endIdx: i };
    }
    i += 1;
  }
  return { error: 'command has an unclosed backtick command substitution' };
}

/**
 * Tokenize a shell string into command segments and nested command substitutions.
 * Keeps quoted argument literals intact (`npx jest -t "commit"` stays one token).
 */
function tokenizeShell(command, isPowerShell) {
  const segments = [];
  const subcommands = [];
  let tokens = [];
  let current = '';
  let hasToken = false;
  let quote = null;

  const flushToken = () => {
    if (hasToken) {
      tokens.push(current);
      current = '';
      hasToken = false;
    }
  };

  const flushSegment = () => {
    flushToken();
    if (tokens.length > 0) {
      segments.push(tokens);
      tokens = [];
    }
  };

  const escChar = isPowerShell ? '`' : '\\';

  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i];

    if (quote === "'") {
      if (ch === "'") {
        if (isPowerShell && command[i + 1] === "'") {
          current += "'";
          i += 1;
        } else {
          quote = null;
        }
      } else {
        current += ch;
      }
      continue;
    }

    if (quote === '"') {
      if (ch === '"') {
        quote = null;
      } else if (ch === escChar && i + 1 < command.length) {
        if (command[i + 1] === '\n') {
          i += 1;
        } else if (command[i + 1] === '\r' && command[i + 2] === '\n') {
          i += 2;
        } else {
          current += command[i + 1];
          i += 1;
        }
      } else if (ch === '$' && command[i + 1] === '(') {
        const sub = extractCommandSubstitution(command, i + 1, isPowerShell);
        if (sub.error) return { error: sub.error };
        subcommands.push(sub.content);
        current += command.slice(i, sub.endIdx + 1);
        i = sub.endIdx;
      } else if (!isPowerShell && ch === '`') {
        const sub = extractBacktickSubstitution(command, i);
        if (sub.error) return { error: sub.error };
        subcommands.push(sub.content);
        current += command.slice(i, sub.endIdx + 1);
        i = sub.endIdx;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      hasToken = true;
      continue;
    }

    if (ch === escChar && i + 1 < command.length) {
      if (command[i + 1] === '\n') {
        i += 1;
      } else if (command[i + 1] === '\r' && command[i + 2] === '\n') {
        i += 2;
      } else {
        current += command[i + 1];
        hasToken = true;
        i += 1;
      }
      continue;
    }

    if (ch === ' ' || ch === '\t') {
      flushToken();
      continue;
    }

    if (
      ch === ';' ||
      ch === '|' ||
      ch === '&' ||
      ch === '\n' ||
      ch === '\r' ||
      ch === '(' ||
      ch === ')' ||
      ch === '{' ||
      ch === '}'
    ) {
      flushSegment();
      continue;
    }

    if (ch === '#' && !hasToken) {
      while (i < command.length && command[i] !== '\n' && command[i] !== '\r') i += 1;
      flushSegment();
      continue;
    }

    if (ch === '$' && command[i + 1] === '(') {
      const sub = extractCommandSubstitution(command, i + 1, isPowerShell);
      if (sub.error) return { error: sub.error };
      subcommands.push(sub.content);
      current += command.slice(i, sub.endIdx + 1);
      hasToken = true;
      i = sub.endIdx;
      continue;
    }

    if (!isPowerShell && ch === '`') {
      const sub = extractBacktickSubstitution(command, i);
      if (sub.error) return { error: sub.error };
      subcommands.push(sub.content);
      current += command.slice(i, sub.endIdx + 1);
      hasToken = true;
      i = sub.endIdx;
      continue;
    }

    current += ch;
    hasToken = true;
  }

  if (quote !== null) return { error: 'command has an unclosed quote' };
  flushSegment();
  return { segments, subcommands };
}

function normalizeCommandName(token) {
  const base = token.split(/[\\/]/).pop() ?? '';
  return base.toLowerCase().replace(/\.(?:exe|cmd|bat)$/, '');
}

function resolveCommandTokens(tokens) {
  const current = [...tokens];
  let idx = 0;
  let splitCount = 0;
  while (idx < current.length) {
    const tok = current[idx];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tok)) {
      idx += 1;
      continue;
    }
    const name = normalizeCommandName(tok);
    if (name === 'command' || name === 'time' || name === 'nohup') {
      idx += 1;
      while (idx < current.length && current[idx].startsWith('-')) idx += 1;
      continue;
    }
    if (name === 'exec') {
      idx += 1;
      while (idx < current.length && current[idx].startsWith('-')) {
        if (current[idx] === '-a') idx += 1;
        idx += 1;
      }
      continue;
    }
    if (name === 'nice') {
      idx += 1;
      while (idx < current.length && current[idx].startsWith('-')) {
        if (current[idx] === '-n') idx += 1;
        idx += 1;
      }
      continue;
    }
    if (name === 'env') {
      idx += 1;
      while (idx < current.length && current[idx].startsWith('-')) {
        const flag = current[idx];
        let splitVal = null;
        let consumeCount = 1;

        if (flag === '--split-string' || /^-[a-zA-Z]*S$/.test(flag)) {
          if (idx + 1 < current.length) {
            splitVal = current[idx + 1];
            consumeCount = 2;
          }
        } else if (flag.startsWith('--split-string=')) {
          splitVal = flag.slice('--split-string='.length);
        } else if (/^-[a-zA-Z]*S.+/.test(flag)) {
          splitVal = flag.replace(/^-[a-zA-Z]*S/, '');
        } else if (ENV_VALUE_FLAGS.has(flag)) {
          idx += 1;
        }

        if (splitVal !== null) {
          splitCount += 1;
          if (splitCount > 8) {
            return { error: 'excessive `env -S` nesting' };
          }
          const why = inspectCommand(splitVal, 'Bash');
          if (why !== null) return { error: why };
          const parsed = tokenizeShell(splitVal, false);
          if (parsed.segments.length === 1) {
            current.splice(idx, consumeCount, ...parsed.segments[0]);
            continue;
          }
          idx += consumeCount;
          continue;
        }

        idx += 1;
      }
      continue;
    }
    break;
  }
  return { tokens: current, cmdIdx: idx };
}

function checkGitSegment(tokens, cmdIdx) {
  let subIdx = -1;
  for (let i = cmdIdx + 1; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok === '--') break;
    if (tok.startsWith('-')) {
      if (GIT_GLOBAL_VALUE_FLAGS.has(tok)) i += 1;
      continue;
    }
    subIdx = i;
    break;
  }
  if (subIdx === -1) return null;

  const sub = tokens[subIdx].toLowerCase();
  if (DENIED_GIT_SUBCOMMANDS.has(sub)) {
    return `\`git ${sub}\` is reserved for the orchestrator or human`;
  }
  if (sub === 'branch') {
    for (let j = subIdx + 1; j < tokens.length; j += 1) {
      const arg = tokens[j];
      if (arg === '--') break;
      if (arg === '--delete' || arg === '--move' || /^-[^-]*[dDmM]/.test(arg)) {
        return `\`git branch ${arg}\` is reserved for the orchestrator or human`;
      }
    }
  }
  return null;
}

function checkGhSegment(tokens, cmdIdx) {
  for (let i = cmdIdx + 1; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok === '--') break;
    if (GH_GLOBAL_VALUE_FLAGS.has(tok)) {
      i += 1;
      continue;
    }
    if (tok.startsWith('-')) continue;
    const sub = tok.toLowerCase();
    if (DENIED_GH_SUBCOMMANDS.has(sub)) {
      return `\`gh ${sub}\` is reserved for the orchestrator or human`;
    }
    break;
  }
  return null;
}

function checkSegment(rawTokens) {
  const resolved = resolveCommandTokens(rawTokens);
  if (resolved.error) return resolved.error;
  const { tokens, cmdIdx } = resolved;
  if (cmdIdx >= tokens.length) return null;
  const cmd = normalizeCommandName(tokens[cmdIdx]);

  if (cmd === 'git') return checkGitSegment(tokens, cmdIdx);
  if (cmd === 'gh') return checkGhSegment(tokens, cmdIdx);

  if (POSIX_SHELLS.has(cmd)) {
    for (let i = cmdIdx + 1; i < tokens.length; i += 1) {
      if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(tokens[i])) {
        let j = i + 1;
        while (j < tokens.length && tokens[j].startsWith('-')) {
          const opt = tokens[j];
          j += 1;
          if (opt === '--') break;
        }
        if (j < tokens.length) return inspectCommand(tokens[j], 'Bash');
      }
    }
  }
  if (POWERSHELL_SHELLS.has(cmd)) {
    for (let i = cmdIdx + 1; i < tokens.length; i += 1) {
      const flag = tokens[i].toLowerCase();
      if ((flag === '-c' || flag === '-command') && i + 1 < tokens.length) {
        return inspectCommand(tokens.slice(i + 1).join(' '), 'PowerShell');
      }
    }
  }
  if (cmd === 'cmd') {
    for (let i = cmdIdx + 1; i < tokens.length; i += 1) {
      const flag = tokens[i].toLowerCase();
      if ((flag === '/c' || flag === '/k') && i + 1 < tokens.length) {
        return inspectCommand(tokens.slice(i + 1).join(' '), 'Bash');
      }
    }
  }
  return null;
}

/** Inspect every segment and nested command, heredoc bodies included. */
function inspectCommand(command, toolName) {
  const isPowerShell = toolName === 'PowerShell';
  const parsed = tokenizeShell(command, isPowerShell);
  if (parsed.error) return parsed.error;
  if (parsed.segments.length === 0 && parsed.subcommands.length === 0) {
    return 'command is empty';
  }

  for (const tokens of parsed.segments) {
    const why = checkSegment(tokens);
    if (why !== null) return why;
  }
  for (const sub of parsed.subcommands) {
    const why = inspectCommand(sub, toolName);
    if (why !== null) return why;
  }
  return null;
}

// Allowlist grammar for a heredoc opening line. Anything outside it (pipes, groups,
// expansions, backslashes, comments, other commands) keeps the body inspected.
// Words consume one character or one quoted part per step and items need leading
// whitespace, so a failed match cannot backtrack exponentially.
const HEREDOC_WORD = '(?:[A-Za-z0-9_./:=,@%+~-]|\'[^\']*\'|"[^"$`\\\\]*")+';
const HEREDOC_REDIRECT = `(?:(?:>>?|2>|&>)[ \\t]*${HEREDOC_WORD}|2>&1|>&2)`;
const heredocOpenerRe = (command, item) =>
  new RegExp(
    `^(?:cd[ \\t]+${HEREDOC_WORD}[ \\t]*(?:&&|;)[ \\t]*)?${command}(?:[ \\t]+${item})*` +
      `[ \\t]+<<(?<dash>-?)(?<quote>['"])(?<name>[A-Za-z_][A-Za-z0-9_]*)\\k<quote>` +
      `(?:>>?[ \\t]*${HEREDOC_WORD})?(?:[ \\t]+${item})*[ \\t]*$`,
  );
const HEREDOC_OPENERS = [
  heredocOpenerRe('(?:cat|tee)', `(?:${HEREDOC_REDIRECT}|${HEREDOC_WORD})`),
  heredocOpenerRe('(?:python3?|node)[ \\t]+-', HEREDOC_REDIRECT),
];

/**
 * Drop the literal body of a quoted heredoc opened on the first line of a Bash
 * command. Returns the command unchanged unless every condition holds.
 */
function dropQuotedHeredocBody(command) {
  if (/[\r\0]/.test(command)) return command;
  const [opener, ...lines] = command.split('\n');
  const match = HEREDOC_OPENERS.map((re) => re.exec(opener)).find(Boolean);
  if (!match) return command;
  const { dash, name } = match.groups;
  const end = lines.findIndex((line) => (dash ? line.replace(/^\t+/, '') : line) === name);
  if (end === -1) return command;
  return [opener, ...lines.slice(end + 1)].join('\n');
}

/**
 * Returns `null` when the shell command has no prohibited Git/gh mutations,
 * otherwise a human-readable denial reason.
 */
export function checkCommand(command, toolName = 'Bash') {
  if (typeof command !== 'string') return 'command is missing or not a string';
  // Only the original command qualifies: nested commands go through `inspectCommand`.
  return inspectCommand(toolName === 'Bash' ? dropQuotedHeredocBody(command) : command, toolName);
}

/** Pure decision for a PreToolUse payload: `{ decision: 'allow' | 'deny', reason }`. */
export function decide(payload) {
  const deny = (why) => ({
    decision: 'deny',
    reason: `Blocked by area-implementer scope & Git guard hook: ${why}.`,
  });

  if (!payload || typeof payload !== 'object') return deny('hook input is not a JSON object');
  if (payload.hook_event_name !== undefined && payload.hook_event_name !== 'PreToolUse') {
    return deny('unexpected hook event');
  }
  if (typeof payload.tool_name !== 'string' || payload.tool_name.trim() === '') {
    return deny('tool_name is missing');
  }

  const toolInput = payload.tool_input;
  if (!toolInput || typeof toolInput !== 'object') return deny('tool_input is missing');

  if (SHELL_TOOLS.has(payload.tool_name)) {
    const why = checkCommand(toolInput.command, payload.tool_name);
    if (why !== null) return deny(why);
    return { decision: 'allow', reason: 'Allowed by area-implementer scope & Git guard hook.' };
  }

  if (FILE_TOOLS.has(payload.tool_name)) {
    const why = checkFileAccess(payload.tool_name, toolInput, payload.cwd);
    if (why !== null) return deny(why);
    return { decision: 'allow', reason: 'Allowed by area-implementer scope & Git guard hook.' };
  }

  return deny(`tool \`${payload.tool_name}\` is not covered by this hook`);
}

function emit({ decision, reason }) {
  const out = {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: decision,
      permissionDecisionReason: reason,
    },
  };
  process.stdout.write(`${JSON.stringify(out)}\n`);
  if (decision !== 'allow') process.stderr.write(`${reason}\n`);
  return decision === 'allow' ? 0 : 2;
}

function main() {
  let result;
  try {
    const raw = fs.readFileSync(0, 'utf8');
    result = decide(JSON.parse(raw));
  } catch (err) {
    result = {
      decision: 'deny',
      reason: `Blocked by area-implementer scope & Git guard hook: cannot read hook input (${err?.message ?? String(err)}).`,
    };
  }
  process.exitCode = emit(result);
}

// Compare script basename case-insensitively so Windows hook path forms never skip `main`.
const SCRIPT_NAME = path.basename(fileURLToPath(import.meta.url)).toLowerCase();
if (path.basename(process.argv[1] ?? '').toLowerCase() === SCRIPT_NAME) {
  try {
    main();
  } catch {
    process.exitCode = 2;
  }
}
