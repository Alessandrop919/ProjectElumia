#!/usr/bin/env node
/**
 * Claude Code `PreToolUse` Hook — Read-only Git Bash Guard for `independent-reviewer`
 *
 * Declared in `.claude/agents/independent-reviewer.md` frontmatter (matcher `Bash`),
 * so it runs only while that subagent is active. Reads the hook JSON from stdin
 * (`tool_name`, `tool_input.command`) and allows only read-only Git inspection:
 * `git diff`, `git show`, `git status`, `git log` with allowlisted options.
 * A leading `git -C <dir>` is accepted only when <dir> is the session's own checkout.
 *
 * Guarantees:
 * - Deny by default. Fails CLOSED (unlike the audit hooks): any parse error,
 *   missing command, non-Bash tool, or unexpected exception is a deny.
 * - Allow: exit 0 with a `permissionDecision: "allow"` JSON decision on stdout.
 * - Deny: exit 2 with a `permissionDecision: "deny"` JSON decision on stdout and
 *   the reason on stderr (exit 2 blocks even if the JSON were not read).
 * - No shell parsing is attempted: any character outside a fixed safe set
 *   (quotes, backslash, `$`, backtick, `;|&<>(){}[]*?!#`, tabs, CR/LF, ...) is
 *   rejected. Safety assumes the Bash tool runs the command in Git Bash (or sh);
 *   non-Bash tools such as PowerShell are rejected by the `tool_name` check.
 * - Options are matched EXACTLY against an allowlist, because Git accepts
 *   unambiguous prefixes of long options (e.g. `--outp=f` for `--output=f`).
 * - Zero external dependencies (Node built-ins only).
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SUBCOMMANDS = new Set(['diff', 'show', 'status', 'log']);
const MAX_COMMAND_LENGTH = 1000;

// Whole command: letters, digits, space and these punctuation characters only.
const SAFE_COMMAND = /^[A-Za-z0-9 ._\/:@^~=,+%-]+$/;
// Revisions, ranges (`a..b`, `a...b`), `rev:path` and pathspecs.
const SAFE_POSITIONAL = /^[A-Za-z0-9._\/:@^~,+=-]+$/;
// Values of `--name=value` options below.
const SAFE_VALUE = /^[A-Za-z0-9%:,._@+-]+$/;

const FLAGS = new Set([
  // diff / show / log output
  '--stat', '--numstat', '--shortstat', '--summary', '--name-only', '--name-status', '--raw',
  '--patch', '-p', '--no-patch', '-s', '--check', '--full-index', '--minimal', '--patience',
  '--histogram', '--find-renames', '-M', '--no-renames', '--word-diff', '--no-color',
  '--color=never', '--ignore-all-space', '-w', '--ignore-space-change', '-b',
  '--ignore-blank-lines', '--no-ext-diff', '--no-textconv', '--cached', '--staged', '--merge-base',
  // log / show history
  '--oneline', '--graph', '--decorate', '--no-decorate', '--abbrev-commit', '--no-abbrev-commit',
  '--merges', '--no-merges', '--first-parent', '--reverse', '--follow', '--full-diff', '--all',
  // status
  '--short', '--long', '--branch', '--porcelain', '--porcelain=v1', '--porcelain=v2',
  '--untracked-files=no', '--untracked-files=normal', '--untracked-files=all', '--ignored',
  '--ahead-behind', '--no-ahead-behind',
]);

const NUMERIC_OPTIONS = /^(?:-[0-9]+|-n[0-9]+|-U[0-9]+|--unified=[0-9]+|--max-count=[0-9]+|--skip=[0-9]+|--abbrev=[0-9]+)$/;
const VALUE_OPTIONS = new Set([
  '--format', '--pretty', '--date', '--since', '--until', '--after', '--before', '--author',
  '--grep', '--diff-filter',
]);

const FORMAT_OPTIONS = new Set(['--format', '--pretty']);
// `..` as a whole path segment; ranges such as `a..b` or `main...HEAD` do not match.
const PARENT_SEGMENT = /(^|\/)\.\.(\/|$)/;
// Git for Windows treats ANY character followed by `:` as a drive prefix (`1:x`, `::x`, `@:x`).
const ABSOLUTE_PATH = /^(?:\/|.:)/;

/**
 * Positional tokens may be paths: with two paths, or one outside the work tree,
 * `git diff` silently switches to no-index mode and reads arbitrary files.
 * Deny absolute paths and `..` segments in the whole token and in the path part
 * of `rev:path`, plus `.env` / `.env.*` files (except `.env.example`).
 */
function checkPathPart(token) {
  const colon = token.indexOf(':');
  const parts = colon === -1 ? [token] : [token, token.slice(colon + 1)];
  for (const part of parts) {
    if (ABSOLUTE_PATH.test(part)) return `argument \`${token}\` is an absolute path`;
    if (PARENT_SEGMENT.test(part)) return `argument \`${token}\` leaves the repository with \`..\``;
    const name = part.split('/').pop().toLowerCase();
    if (name === '.env' || (name.startsWith('.env.') && name !== '.env.example')) {
      return `argument \`${token}\` names an environment secrets file`;
    }
  }
  return null;
}

/**
 * Returns `null` when the command is an allowed read-only Git inspection,
 * otherwise a human-readable denial reason.
 */
export function checkCommand(command) {
  if (typeof command !== 'string') return 'command is missing or not a string';
  if (command.length > MAX_COMMAND_LENGTH) return 'command is too long';
  if (!SAFE_COMMAND.test(command)) {
    return 'command contains a shell metacharacter, quote, escape or control character';
  }

  const tokens = command.split(' ').filter((t) => t !== '');
  if (tokens.length === 0) return 'command is empty';
  if (tokens[0] !== 'git') return 'only `git` is allowed';
  if (tokens.length < 2 || !SUBCOMMANDS.has(tokens[1])) {
    return 'only `git diff`, `git show`, `git status` and `git log` are allowed, with no global options before the subcommand';
  }

  let pathsOnly = false;
  for (let i = 2; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.startsWith('~')) return `argument \`${token}\` would be tilde-expanded`;

    if (pathsOnly || !token.startsWith('-')) {
      if (token.startsWith('-')) return `argument \`${token}\` after \`--\` looks like an option`;
      if (!SAFE_POSITIONAL.test(token)) return `argument \`${token}\` is not a plain revision or path`;
      const pathWhy = checkPathPart(token);
      if (pathWhy !== null) return pathWhy;
      continue;
    }

    if (token === '--') {
      pathsOnly = true;
      continue;
    }
    if (FLAGS.has(token) || NUMERIC_OPTIONS.test(token)) continue;
    if (token === '-n') {
      const next = tokens[i + 1];
      if (next === undefined || !/^[0-9]+$/.test(next)) return '`-n` needs a numeric value';
      i += 1;
      continue;
    }
    const eq = token.indexOf('=');
    if (eq > 0 && VALUE_OPTIONS.has(token.slice(0, eq)) && SAFE_VALUE.test(token.slice(eq + 1))) {
      // `%G*` placeholders (`%GG`, `%GS`, `%GK`, ...), also with a `+`/`-` modifier
      // (`%+GG`, `%-GS`), make Git run gpg to verify signatures.
      if (FORMAT_OPTIONS.has(token.slice(0, eq)) && /%[+-]?G/.test(token)) {
        return `option \`${token}\` uses a %G signature placeholder, which runs gpg`;
      }
      continue;
    }
    return `option \`${token}\` is not on the read-only allowlist`;
  }
  return null;
}

// Drive letter on Windows: Git Bash maps `/x` under its own install root, not the current drive.
const OWN_ROOT_PATH = process.platform === 'win32' ? /^[A-Za-z]:\// : /^\//;

/**
 * Drops a redundant `git -C <root>` when <root> is one of `roots`. The whole command
 * must pass the length and character checks first, and `..` is never accepted:
 * `path.resolve` would collapse it, discarding text before it was inspected.
 */
function stripOwnRoot(command, roots) {
  if (typeof command !== 'string' || command.length > MAX_COMMAND_LENGTH || !SAFE_COMMAND.test(command)) {
    return command;
  }
  const match = /^git -C (\S+) /.exec(command);
  if (!match || !OWN_ROOT_PATH.test(match[1]) || PARENT_SEGMENT.test(match[1])) return command;
  const same = (root) =>
    typeof root === 'string' && root !== '' && path.relative(path.resolve(root), path.resolve(match[1])) === '';
  return roots.some(same) ? `git ${command.slice(match[0].length)}` : command;
}

/** Pure decision for a PreToolUse payload: `{ decision: 'allow' | 'deny', reason }`. */
export function decide(payload) {
  const deny = (why) => ({
    decision: 'deny',
    reason: `Blocked by independent-reviewer read-only Git hook: ${why}. Allowed: git diff | show | status | log with plain arguments.`,
  });
  if (!payload || typeof payload !== 'object') return deny('hook input is not a JSON object');
  if (payload.hook_event_name !== undefined && payload.hook_event_name !== 'PreToolUse') {
    return deny('unexpected hook event');
  }
  if (payload.tool_name !== 'Bash') return deny('only the Bash tool is guarded by this hook');
  const toolInput = payload.tool_input;
  if (!toolInput || typeof toolInput !== 'object') return deny('tool_input is missing');
  const roots = [process.env.CLAUDE_PROJECT_DIR, payload.cwd];
  const why = checkCommand(stripOwnRoot(toolInput.command, roots));
  if (why !== null) return deny(why);
  return { decision: 'allow', reason: 'Read-only Git inspection allowed by independent-reviewer hook.' };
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
      reason: `Blocked by independent-reviewer read-only Git hook: cannot read hook input (${err?.message ?? String(err)}).`,
    };
  }
  process.exitCode = emit(result);
}

// Run as a script unless imported (tests). Compared by file name, case-insensitively, so
// Windows drive-letter or slash differences in the hook path cannot silently skip `main`.
const SCRIPT_NAME = path.basename(fileURLToPath(import.meta.url)).toLowerCase();
if (path.basename(process.argv[1] ?? '').toLowerCase() === SCRIPT_NAME) {
  try {
    main();
  } catch {
    process.exitCode = 2;
  }
}
