#!/usr/bin/env node
/**
 * Antigravity `PreToolUse` Hook — Workspace Safety Guard
 *
 * Enforces deterministic file and command guardrails for Antigravity
 * (`read_file`, `write_file`, `edit_file`, `run_command`):
 * - `read_file` / `write_file` / `edit_file` (`args.Path`):
 *   - `"deny"` on `.env` / `.env.*` (except `.env.example`),
 *     `supabase/signing_keys.json`, `supabase/.temp/**`, and
 *     `CLAUDE.md` / `CLAUDE.local.md` / `.claude/CLAUDE.md`.
 *   - `"force_ask"` on `write_file` / `edit_file` targeting `docs/product/**`,
 *     `docs/requirements/**`, `docs/designs/**`, or `docs/architecture/**`.
 * - `run_command` (`args.CommandLine`):
 *   - `"deny"` on `git push` with `--force` / `-f` / `+ref`, `git` with
 *     `--no-verify` / `commit -n` / `core.hooksPath=`, and
 *     `npx expo-doctor` / `npx eas-cli` without `--no-install`.
 *   - `"force_ask"` on `git reset --hard`, `git rebase`, `git merge`,
 *     `git branch -d/-D`, and `gh pr merge`.
 *
 * Guarantees:
 * - Zero external dependencies (Node built-ins only).
 * - Strict protojson-compatible stdout: emits ONLY `{"decision", "reason"?}`
 *   and ALWAYS exits with code 0 (Antigravity fails open on non-zero exits
 *   or unknown JSON fields).
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT_REPO_ROOT = path.resolve(SCRIPT_DIR, "..", "..");

const FILE_TOOLS = new Set(["read_file", "write_file", "edit_file"]);
const WRITE_TOOLS = new Set(["write_file", "edit_file"]);

const PROTECTED_WRITE_DIRS = [
  "docs/product",
  "docs/requirements",
  "docs/designs",
  "docs/architecture",
];

const DENIED_CLAUDE_FILES = new Set(["claude.md", "claude.local.md", ".claude/claude.md"]);

const DECISION_RANK = { allow: 0, force_ask: 1, deny: 2 };

// Git global options that consume the following token as their value.
const GIT_GLOBAL_VALUE_FLAGS = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--super-prefix",
  "--attr-source",
  "--config-env",
]);

const GIT_PUSH_VALUE_FLAGS = new Set(["-o", "--push-option", "--repo", "--exec", "--receive-pack"]);

const GIT_COMMIT_VALUE_FLAGS = new Set([
  "--message",
  "--file",
  "--reuse-message",
  "--reedit-message",
  "--fixup",
  "--squash",
  "--author",
  "--date",
  "--template",
  "--pathspec-from-file",
  "--trailer",
]);
const GIT_COMMIT_SHORT_VALUE_CHARS = new Set(["m", "F", "C", "c", "t"]);

const NPX_VALUE_FLAGS = new Set([
  "-w",
  "--workspace",
  "--userconfig",
  "--cache",
  "--prefix",
  "--node-options",
]);

const GIT_CONFIG_VALUE_FLAGS = new Set([
  "-f",
  "--file",
  "--blob",
  "--type",
  "--default",
  "--comment",
  "--value",
]);

const GH_GLOBAL_VALUE_FLAGS = new Set(["-R", "--repo", "-h", "--hostname"]);

const ENV_VALUE_FLAGS = new Set(["-u", "--unset", "-C", "--chdir"]);
const POSIX_SHELLS = new Set(["sh", "bash", "zsh", "dash", "ash", "ksh"]);
const POWERSHELL_SHELLS = new Set(["pwsh", "powershell"]);

const BLOCKED_NPX_PACKAGES = new Set(["expo-doctor", "eas-cli"]);
const CORE_HOOKS_PATH_ASSIGN_RE = /^core\.hookspath=/i;
const CORE_HOOKS_PATH_KEY_RE = /^core\.hookspath$/i;

function pickStricter(a, b) {
  if (!a) return b;
  if (!b) return a;
  return DECISION_RANK[b.decision] > DECISION_RANK[a.decision] ? b : a;
}

/** Lexically normalize POSIX, Windows drive, or relative paths across `/` and `\`. */
function parseNormalizedPath(rawPath) {
  let cleaned = rawPath.replace(/\\/g, "/");
  if (/^\/\/\?\/[A-Za-z]:\//.test(cleaned)) {
    cleaned = cleaned.slice(4);
  }
  if (cleaned.startsWith("//")) {
    return { type: "unc", root: "//", segments: [] };
  }
  if (/^[A-Za-z]:(?:$|[^/])/.test(cleaned)) {
    return { type: "drive-relative", root: "", segments: [] };
  }

  let type = "relative";
  let root = "";
  let rest = cleaned;

  if (/^[A-Za-z]:\//.test(cleaned)) {
    type = "drive";
    root = `${cleaned[0].toLowerCase()}:/`;
    rest = cleaned.slice(3);
  } else if (cleaned.startsWith("/")) {
    type = "posix";
    root = "/";
    rest = cleaned.slice(1);
  }

  const segments = [];
  for (const seg of rest.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (segments.length > 0 && segments[segments.length - 1] !== "..") {
        segments.pop();
      } else if (type === "relative") {
        segments.push("..");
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

function normalizeSegmentForMatch(seg, stripAds = false) {
  if (seg === "." || seg === "..") return seg;
  let norm = seg.toLowerCase();
  if (stripAds) {
    norm = norm.replace(/:.*$/, "");
  }
  return norm.replace(/[. ]+$/, "");
}

function resolveRepoRelative(rawPath, payloadCwd) {
  const target = parseNormalizedPath(rawPath);
  if (target.type === "drive-relative" || target.type === "unc") {
    return { error: `path \`${rawPath}\` uses an unsupported drive-relative or UNC prefix` };
  }

  const scriptRepo = parseNormalizedPath(SCRIPT_REPO_ROOT);
  const cwdTrimmed = typeof payloadCwd === "string" ? payloadCwd.trim() : "";
  let repo = scriptRepo;
  let base = scriptRepo;

  if (cwdTrimmed !== "") {
    const parsedCwd = parseNormalizedPath(cwdTrimmed);
    if (parsedCwd.type === "drive" || parsedCwd.type === "posix") {
      const cwdCaseInsensitive = parsedCwd.type === "drive" || process.platform === "win32";
      const cwdInsideScriptRepo =
        parsedCwd.type === scriptRepo.type &&
        parsedCwd.root === scriptRepo.root &&
        segmentsMatchPrefix(parsedCwd.segments, scriptRepo.segments, cwdCaseInsensitive);
      if (cwdInsideScriptRepo) {
        base = parsedCwd;
      } else {
        repo = parsedCwd;
        base = parsedCwd;
      }
    }
  }

  const caseInsensitive = repo.type === "drive" || process.platform === "win32";

  let resolved = target;
  if (target.type === "relative") {
    const combined = [...base.segments];
    for (const seg of target.segments) {
      if (seg === "..") {
        if (combined.length > 0 && combined[combined.length - 1] !== "..") {
          combined.pop();
        } else if (base.type === "relative") {
          combined.push("..");
        }
      } else {
        combined.push(seg);
      }
    }
    resolved = { type: base.type, root: base.root, segments: combined };
  }

  const isWindowsPath = resolved.type === "drive" || process.platform === "win32";
  const insideRepo =
    resolved.type === repo.type &&
    resolved.root === repo.root &&
    segmentsMatchPrefix(resolved.segments, repo.segments, caseInsensitive);

  if (!insideRepo) {
    return {
      outsideRepo: true,
      relPath: null,
      fullSegments: resolved.segments,
      isWindowsPath,
    };
  }

  return {
    outsideRepo: false,
    relPath: resolved.segments.slice(repo.segments.length).join("/"),
    fullSegments: resolved.segments,
    isWindowsPath,
  };
}

/**
 * Evaluate `read_file`, `write_file`, or `edit_file` against workspace safety rules.
 * Returns `{ decision: "allow" | "deny" | "force_ask", reason?: string }`.
 */
export function checkFileAccess(toolName, rawPath, payloadCwd) {
  if (!FILE_TOOLS.has(toolName)) {
    return { decision: "allow" };
  }
  if (typeof rawPath !== "string" || rawPath.trim() === "") {
    return { decision: "allow" };
  }
  if (rawPath.includes("\0")) {
    return { decision: "deny", reason: "Blocked by Antigravity safety guard: path contains a NUL byte." };
  }

  const resolved = resolveRepoRelative(rawPath, payloadCwd);
  if (resolved.error) {
    return { decision: "deny", reason: `Blocked by Antigravity safety guard: ${resolved.error}.` };
  }

  const stripAds = resolved.isWindowsPath;
  const normFullSegments = resolved.fullSegments.map((seg) => normalizeSegmentForMatch(seg, stripAds));
  const relMatch =
    resolved.relPath === null
      ? null
      : resolved.relPath
          .split("/")
          .map((seg) => normalizeSegmentForMatch(seg, stripAds))
          .join("/");

  const baseName = normFullSegments[normFullSegments.length - 1] ?? "";
  if (baseName === ".env" || (baseName.startsWith(".env.") && baseName !== ".env.example")) {
    return {
      decision: "deny",
      reason: "Blocked by Antigravity safety guard: `.env` environment secrets files are blocked.",
    };
  }

  const candidate = relMatch ?? normFullSegments.join("/");
  if (
    candidate === "supabase/signing_keys.json" ||
    candidate.endsWith("/supabase/signing_keys.json")
  ) {
    return {
      decision: "deny",
      reason: "Blocked by Antigravity safety guard: `supabase/signing_keys.json` is blocked.",
    };
  }

  if (
    candidate === "supabase/.temp" ||
    candidate.startsWith("supabase/.temp/") ||
    candidate.includes("/supabase/.temp/") ||
    candidate.endsWith("/supabase/.temp")
  ) {
    return {
      decision: "deny",
      reason: "Blocked by Antigravity safety guard: `supabase/.temp/**` is blocked.",
    };
  }

  if (relMatch !== null && DENIED_CLAUDE_FILES.has(relMatch)) {
    return {
      decision: "deny",
      reason: `Blocked by Antigravity safety guard: \`${resolved.relPath}\` is blocked.`,
    };
  }

  if (WRITE_TOOLS.has(toolName) && relMatch !== null) {
    for (const dir of PROTECTED_WRITE_DIRS) {
      if (relMatch === dir || relMatch.startsWith(`${dir}/`)) {
        return {
          decision: "force_ask",
          reason: `Human approval required (AGENTS.md): modifying \`${dir}/**\` requires explicit confirmation.`,
        };
      }
    }
  }

  return { decision: "allow" };
}

/** Extract `$(...)` inner text respecting nested parentheses, quotes, and escapes. */
function extractCommandSubstitution(command, openParenIdx, isPowerShell) {
  let depth = 1;
  let quote = null;
  let i = openParenIdx + 1;
  const esc = isPowerShell ? "`" : "\\";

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
      if (ch === esc && i + 1 < command.length) {
        i += 2;
        continue;
      }
      if (ch === '"') quote = null;
      i += 1;
      continue;
    }

    if (ch === esc && i + 1 < command.length) {
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === "(") {
      depth += 1;
    } else if (ch === ")") {
      depth -= 1;
      if (depth === 0) return { content: command.slice(openParenIdx + 1, i), endIdx: i };
    }
    i += 1;
  }
  return { error: "command has an unclosed `$(...)` substitution" };
}

function extractBacktickSubstitution(command, startTickIdx) {
  let i = startTickIdx + 1;
  while (i < command.length) {
    const ch = command[i];
    if (ch === "\\" && i + 1 < command.length) {
      i += 2;
      continue;
    }
    if (ch === "`") {
      return { content: command.slice(startTickIdx + 1, i), endIdx: i };
    }
    i += 1;
  }
  return { error: "command has an unclosed backtick command substitution" };
}

/**
 * Tokenize a shell command string into command segments and nested command substitutions.
 * Keeps quoted argument literals intact (`git commit -m "ok"` stays discrete tokens).
 */
function tokenizeShell(command, isPowerShell) {
  const segments = [];
  const subcommands = [];
  let tokens = [];
  let current = "";
  let hasToken = false;
  let quote = null;

  const flushToken = () => {
    if (hasToken) {
      tokens.push(current);
      current = "";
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

  const escChar = isPowerShell ? "`" : "\\";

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
        if (command[i + 1] === "\n") {
          i += 1;
        } else if (command[i + 1] === "\r" && command[i + 2] === "\n") {
          i += 2;
        } else {
          current += command[i + 1];
          i += 1;
        }
      } else if (ch === "$" && command[i + 1] === "(") {
        const sub = extractCommandSubstitution(command, i + 1, isPowerShell);
        if (sub.error) return { error: sub.error };
        subcommands.push(sub.content);
        current += command.slice(i, sub.endIdx + 1);
        i = sub.endIdx;
      } else if (!isPowerShell && ch === "`") {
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
      if (command[i + 1] === "\n") {
        i += 1;
      } else if (command[i + 1] === "\r" && command[i + 2] === "\n") {
        i += 2;
      } else {
        current += command[i + 1];
        hasToken = true;
        i += 1;
      }
      continue;
    }

    if (ch === " " || ch === "\t") {
      flushToken();
      continue;
    }

    if (
      ch === ";" ||
      ch === "|" ||
      ch === "&" ||
      ch === "\n" ||
      ch === "\r" ||
      ch === "(" ||
      ch === ")" ||
      ch === "{" ||
      ch === "}"
    ) {
      flushSegment();
      continue;
    }

    if (ch === "#" && !hasToken) {
      while (i < command.length && command[i] !== "\n" && command[i] !== "\r") i += 1;
      flushSegment();
      continue;
    }

    if (ch === "$" && command[i + 1] === "(") {
      const sub = extractCommandSubstitution(command, i + 1, isPowerShell);
      if (sub.error) return { error: sub.error };
      subcommands.push(sub.content);
      current += command.slice(i, sub.endIdx + 1);
      hasToken = true;
      i = sub.endIdx;
      continue;
    }

    if (!isPowerShell && ch === "`") {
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

  if (quote !== null) return { error: "command has an unclosed quote" };
  flushSegment();
  return { segments, subcommands };
}

function normalizeCommandName(token) {
  const base = token.split(/[\\/]/).pop() ?? "";
  return base.toLowerCase().replace(/\.(?:exe|cmd|bat)$/, "");
}

function resolveCommandTokens(tokens, isPowerShell) {
  const current = [...tokens];
  let idx = 0;
  let splitCount = 0;
  let envResult = { decision: "allow" };

  while (idx < current.length) {
    const tok = current[idx];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tok)) {
      if (/^GIT_CONFIG_PARAMETERS=/i.test(tok) && /core\.hookspath=/i.test(tok)) {
        envResult = pickStricter(envResult, {
          decision: "deny",
          reason: "Blocked by Antigravity safety guard: setting `core.hooksPath` via `GIT_CONFIG_PARAMETERS` is blocked.",
        });
      }
      idx += 1;
      continue;
    }
    const name = normalizeCommandName(tok);
    if (name === "command" || name === "time" || name === "nohup") {
      idx += 1;
      while (idx < current.length && current[idx].startsWith("-")) idx += 1;
      continue;
    }
    if (name === "exec") {
      idx += 1;
      while (idx < current.length && current[idx].startsWith("-")) {
        if (current[idx] === "-a") idx += 1;
        idx += 1;
      }
      continue;
    }
    if (name === "nice") {
      idx += 1;
      while (idx < current.length && current[idx].startsWith("-")) {
        if (current[idx] === "-n") idx += 1;
        idx += 1;
      }
      continue;
    }
    if (name === "env") {
      idx += 1;
      while (idx < current.length && current[idx].startsWith("-")) {
        const flag = current[idx];
        let splitVal = null;
        let consumeCount = 1;

        if (flag === "--split-string" || /^-[a-zA-Z]*S$/.test(flag)) {
          if (idx + 1 < current.length) {
            splitVal = current[idx + 1];
            consumeCount = 2;
          }
        } else if (flag.startsWith("--split-string=")) {
          splitVal = flag.slice("--split-string=".length);
        } else if (/^-[a-zA-Z]*S.+/.test(flag)) {
          splitVal = flag.replace(/^-[a-zA-Z]*S/, "");
        } else if (ENV_VALUE_FLAGS.has(flag)) {
          idx += 1;
        }

        if (splitVal !== null) {
          splitCount += 1;
          if (splitCount > 8) {
            return {
              result: {
                decision: "force_ask",
                reason: "Human approval required: excessive `env -S` nesting.",
              },
            };
          }
          envResult = pickStricter(envResult, checkCommand(splitVal, false));
          const parsed = tokenizeShell(splitVal, isPowerShell);
          if (parsed.segments && parsed.segments.length === 1) {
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

  return { tokens: current, cmdIdx: idx, envResult };
}

function checkGitSegment(tokens, cmdIdx) {
  let result = { decision: "allow" };
  let subIdx = -1;

  for (let i = cmdIdx + 1; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok === "--") break;
    if (tok === "--no-verify") {
      result = pickStricter(result, {
        decision: "deny",
        reason: "Blocked by Antigravity safety guard: `git --no-verify` is blocked.",
      });
    }
    if (tok.startsWith("-")) {
      if (tok === "-c" || tok === "--config-env") {
        const val = tokens[i + 1] ?? "";
        if (CORE_HOOKS_PATH_ASSIGN_RE.test(val)) {
          result = pickStricter(result, {
            decision: "deny",
            reason: "Blocked by Antigravity safety guard: overriding `core.hooksPath` is blocked.",
          });
        }
        i += 1;
        continue;
      }
      if (tok.startsWith("-c") && tok.length > 2 && CORE_HOOKS_PATH_ASSIGN_RE.test(tok.slice(2))) {
        result = pickStricter(result, {
          decision: "deny",
          reason: "Blocked by Antigravity safety guard: overriding `core.hooksPath` is blocked.",
        });
        continue;
      }
      if (tok.startsWith("--config-env=") && CORE_HOOKS_PATH_ASSIGN_RE.test(tok.slice("--config-env=".length))) {
        result = pickStricter(result, {
          decision: "deny",
          reason: "Blocked by Antigravity safety guard: overriding `core.hooksPath` is blocked.",
        });
        continue;
      }
      if (GIT_GLOBAL_VALUE_FLAGS.has(tok)) {
        i += 1;
      }
      continue;
    }
    subIdx = i;
    break;
  }

  if (subIdx === -1) return result;
  const sub = tokens[subIdx].toLowerCase();

  if (sub === "push") {
    let afterDoubleDash = false;
    for (let i = subIdx + 1; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (!afterDoubleDash) {
        if (tok === "--") {
          afterDoubleDash = true;
          continue;
        }
        if (tok === "--no-verify") {
          result = pickStricter(result, {
            decision: "deny",
            reason: "Blocked by Antigravity safety guard: `git push --no-verify` is blocked.",
          });
          continue;
        }
        if (
          tok === "--force" ||
          tok === "--force-with-lease" ||
          tok.startsWith("--force-with-lease=") ||
          tok === "--force-if-includes"
        ) {
          result = pickStricter(result, {
            decision: "deny",
            reason: `Blocked by Antigravity safety guard: \`git push ${tok}\` is blocked.`,
          });
          continue;
        }
        if (GIT_PUSH_VALUE_FLAGS.has(tok)) {
          i += 1;
          continue;
        }
        if (tok.startsWith("-") && !tok.startsWith("--")) {
          for (const ch of tok.slice(1)) {
            if (ch === "o") break;
            if (ch === "f") {
              result = pickStricter(result, {
                decision: "deny",
                reason: `Blocked by Antigravity safety guard: \`git push ${tok}\` force-push is blocked.`,
              });
              break;
            }
          }
          continue;
        }
      }
      if (tok.startsWith("+")) {
        result = pickStricter(result, {
          decision: "deny",
          reason: `Blocked by Antigravity safety guard: force refspec \`${tok}\` in \`git push\` is blocked.`,
        });
      }
    }
    return result;
  }

  if (sub === "commit") {
    let afterDoubleDash = false;
    for (let i = subIdx + 1; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (!afterDoubleDash) {
        if (tok === "--") {
          afterDoubleDash = true;
          continue;
        }
        if (tok === "--no-verify") {
          result = pickStricter(result, {
            decision: "deny",
            reason: "Blocked by Antigravity safety guard: `git commit --no-verify` is blocked.",
          });
          continue;
        }
        if (GIT_COMMIT_VALUE_FLAGS.has(tok)) {
          i += 1;
          continue;
        }
        if (tok.startsWith("-") && !tok.startsWith("--")) {
          const chars = tok.slice(1);
          for (let j = 0; j < chars.length; j += 1) {
            const ch = chars[j];
            if (ch === "n") {
              result = pickStricter(result, {
                decision: "deny",
                reason: "Blocked by Antigravity safety guard: `git commit -n` (`--no-verify`) is blocked.",
              });
              break;
            }
            if (GIT_COMMIT_SHORT_VALUE_CHARS.has(ch)) {
              if (j === chars.length - 1) {
                i += 1;
              }
              break;
            }
          }
        }
      }
    }
    return result;
  }

  if (sub === "config") {
    let readOnlyMode = false;
    let unsetMode = false;
    const positionals = [];
    for (let i = subIdx + 1; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok === "--") {
        positionals.push(...tokens.slice(i + 1));
        break;
      }
      if (CORE_HOOKS_PATH_ASSIGN_RE.test(tok)) {
        result = pickStricter(result, {
          decision: "deny",
          reason: "Blocked by Antigravity safety guard: setting `core.hooksPath` is blocked.",
        });
      }
      if (GIT_CONFIG_VALUE_FLAGS.has(tok)) {
        i += 1;
        continue;
      }
      if (
        tok === "--get" ||
        tok === "--get-all" ||
        tok === "--get-regexp" ||
        tok === "--list" ||
        tok === "-l"
      ) {
        readOnlyMode = true;
      } else if (tok === "--unset" || tok === "--unset-all") {
        unsetMode = true;
      } else if (!tok.startsWith("-")) {
        positionals.push(tok);
      }
    }
    const subAction = positionals[0]?.toLowerCase();
    if (subAction === "unset") {
      unsetMode = true;
    }
    if (unsetMode) {
      const targetKey = subAction === "unset" ? positionals[1] : positionals[0];
      if (targetKey && CORE_HOOKS_PATH_KEY_RE.test(targetKey)) {
        result = pickStricter(result, {
          decision: "deny",
          reason: "Blocked by Antigravity safety guard: unsetting `core.hooksPath` is blocked.",
        });
      }
    } else if (!readOnlyMode) {
      const isLegacySet = positionals.length >= 2 && CORE_HOOKS_PATH_KEY_RE.test(positionals[0]);
      const isModernSet =
        subAction === "set" && positionals.length >= 2 && CORE_HOOKS_PATH_KEY_RE.test(positionals[1]);
      if (isLegacySet || isModernSet) {
        result = pickStricter(result, {
          decision: "deny",
          reason: "Blocked by Antigravity safety guard: setting `core.hooksPath` is blocked.",
        });
      }
    }
    return result;
  }

  // Check `--no-verify` on other git subcommands (e.g. merge, am, rebase).
  for (let i = subIdx + 1; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok === "--") break;
    if (tok === "--message" || tok === "-m") {
      i += 1;
      continue;
    }
    if (tok === "--no-verify") {
      result = pickStricter(result, {
        decision: "deny",
        reason: `Blocked by Antigravity safety guard: \`git ${sub} --no-verify\` is blocked.`,
      });
    }
  }

  if (sub === "reset") {
    for (let i = subIdx + 1; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok === "--") break;
      if (tok === "--hard") {
        result = pickStricter(result, {
          decision: "force_ask",
          reason: "Human approval required (AGENTS.md): `git reset --hard` requires explicit confirmation.",
        });
      }
    }
  } else if (sub === "rebase") {
    result = pickStricter(result, {
      decision: "force_ask",
      reason: "Human approval required (AGENTS.md): `git rebase` requires explicit confirmation.",
    });
  } else if (sub === "merge") {
    result = pickStricter(result, {
      decision: "force_ask",
      reason: "Human approval required (AGENTS.md): `git merge` requires explicit confirmation.",
    });
  } else if (sub === "branch") {
    for (let i = subIdx + 1; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok === "--") break;
      if (tok === "--delete" || (tok.startsWith("-") && !tok.startsWith("--") && /[dD]/.test(tok.slice(1)))) {
        result = pickStricter(result, {
          decision: "force_ask",
          reason: `Human approval required (AGENTS.md): \`git branch ${tok}\` requires explicit confirmation.`,
        });
      }
    }
  }

  return result;
}

function normalizeNpxPackage(rawPkg) {
  return rawPkg.replace(/(?<=.)@[^/]*$/, "").toLowerCase();
}

function checkNpxSegment(tokens, cmdIdx, isPowerShell) {
  let hasNoInstall = false;
  let shellIsPowerShell = isPowerShell;
  let result = { decision: "allow" };
  const packages = [];
  const callCommands = [];

  for (let i = cmdIdx + 1; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok === "--no-install") {
      hasNoInstall = true;
      continue;
    }
    if (tok === "--") {
      if (i + 1 < tokens.length) {
        packages.push(tokens[i + 1]);
      }
      break;
    }
    if (tok === "-c" || tok === "--call") {
      if (i + 1 < tokens.length) {
        callCommands.push(tokens[i + 1]);
        i += 1;
      }
      continue;
    }
    if (tok.startsWith("--call=")) {
      callCommands.push(tok.slice("--call=".length));
      continue;
    }
    if (tok.startsWith("-c") && tok.length > 2) {
      callCommands.push(tok.slice(2));
      continue;
    }
    if (tok === "--shell") {
      if (i + 1 < tokens.length) {
        const shellName = normalizeCommandName(tokens[i + 1]);
        if (POSIX_SHELLS.has(shellName)) shellIsPowerShell = false;
        else if (POWERSHELL_SHELLS.has(shellName)) shellIsPowerShell = true;
        i += 1;
      }
      continue;
    }
    if (tok.startsWith("--shell=")) {
      const shellName = normalizeCommandName(tok.slice("--shell=".length));
      if (POSIX_SHELLS.has(shellName)) shellIsPowerShell = false;
      else if (POWERSHELL_SHELLS.has(shellName)) shellIsPowerShell = true;
      continue;
    }
    if (tok === "-p" || tok === "--package") {
      if (i + 1 < tokens.length) {
        packages.push(tokens[i + 1]);
        i += 1;
      }
      continue;
    }
    if (tok.startsWith("--package=")) {
      packages.push(tok.slice("--package=".length));
      continue;
    }
    if (tok.startsWith("-p") && tok.length > 2) {
      packages.push(tok.slice(2));
      continue;
    }
    if (NPX_VALUE_FLAGS.has(tok)) {
      i += 1;
      continue;
    }
    if (tok.startsWith("-")) {
      continue;
    }
    packages.push(tok);
    break;
  }

  for (const callCmd of callCommands) {
    result = pickStricter(result, checkCommand(callCmd, shellIsPowerShell));
  }

  if (!hasNoInstall) {
    for (const pkg of packages) {
      const normalized = normalizeNpxPackage(pkg);
      if (BLOCKED_NPX_PACKAGES.has(normalized)) {
        result = pickStricter(result, {
          decision: "deny",
          reason: `Blocked by Antigravity safety guard: \`npx ${normalized}\` requires \`--no-install\` (AGENTS.md).`,
        });
      }
    }
  }

  return result;
}

function checkGhSegment(tokens, cmdIdx) {
  const positionals = [];
  for (let i = cmdIdx + 1; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok === "--") break;
    if (GH_GLOBAL_VALUE_FLAGS.has(tok)) {
      i += 1;
      continue;
    }
    if (tok.startsWith("-")) continue;
    positionals.push(tok.toLowerCase());
    if (positionals.length >= 2) break;
  }

  if (positionals[0] === "pr" && positionals[1] === "merge") {
    return {
      decision: "force_ask",
      reason: "Human approval required (AGENTS.md): `gh pr merge` requires explicit confirmation.",
    };
  }

  return { decision: "allow" };
}

function checkSegment(rawTokens, isPowerShell) {
  const resolved = resolveCommandTokens(rawTokens, isPowerShell);
  if (resolved.result) return resolved.result;

  const { tokens, cmdIdx, envResult } = resolved;
  let result = envResult;
  if (cmdIdx >= tokens.length) return result;

  const cmd = normalizeCommandName(tokens[cmdIdx]);

  if (cmd === "git") {
    return pickStricter(result, checkGitSegment(tokens, cmdIdx));
  }
  if (cmd === "npx") {
    return pickStricter(result, checkNpxSegment(tokens, cmdIdx, isPowerShell));
  }
  if (cmd === "gh") {
    return pickStricter(result, checkGhSegment(tokens, cmdIdx));
  }

  if (POSIX_SHELLS.has(cmd)) {
    for (let i = cmdIdx + 1; i < tokens.length; i += 1) {
      if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(tokens[i])) {
        let j = i + 1;
        while (j < tokens.length && tokens[j].startsWith("-")) {
          const opt = tokens[j];
          j += 1;
          if (opt === "--") break;
        }
        if (j < tokens.length) {
          result = pickStricter(result, checkCommand(tokens[j], false));
        }
      }
    }
  } else if (POWERSHELL_SHELLS.has(cmd)) {
    for (let i = cmdIdx + 1; i < tokens.length; i += 1) {
      const flag = tokens[i].toLowerCase();
      if ((flag === "-c" || flag === "-command") && i + 1 < tokens.length) {
        result = pickStricter(result, checkCommand(tokens.slice(i + 1).join(" "), true));
        break;
      }
    }
  } else if (cmd === "cmd") {
    for (let i = cmdIdx + 1; i < tokens.length; i += 1) {
      const flag = tokens[i].toLowerCase();
      if ((flag === "/c" || flag === "/k") && i + 1 < tokens.length) {
        result = pickStricter(result, checkCommand(tokens.slice(i + 1).join(" "), false));
        break;
      }
    }
  }

  return result;
}

/**
 * Evaluate a `run_command` command line string.
 * Returns `{ decision: "allow" | "deny" | "force_ask", reason?: string }`.
 */
export function checkCommand(command, isPowerShell = process.platform === "win32") {
  if (typeof command !== "string" || command.trim() === "") {
    return { decision: "allow" };
  }

  const parsed = tokenizeShell(command, isPowerShell);
  if (parsed.error) {
    return {
      decision: "force_ask",
      reason: `Human approval required: ${parsed.error}.`,
    };
  }

  let result = { decision: "allow" };
  for (const tokens of parsed.segments) {
    result = pickStricter(result, checkSegment(tokens, isPowerShell));
  }
  for (const sub of parsed.subcommands) {
    result = pickStricter(result, checkCommand(sub, isPowerShell));
  }
  return result;
}

/**
 * Pure decision function for an Antigravity `PreToolUse` payload.
 * Returns `{ decision: "allow" | "deny" | "force_ask", reason?: string }`.
 */
export function decide(payload, isPowerShell = process.platform === "win32") {
  if (!payload || typeof payload !== "object") {
    return { decision: "allow" };
  }

  const toolCall = payload.toolCall && typeof payload.toolCall === "object" ? payload.toolCall : null;
  if (!toolCall || typeof toolCall.name !== "string") {
    return { decision: "allow" };
  }

  const toolName = toolCall.name.trim().toLowerCase().replace(/^cortex_step_type_/, "");
  const args = toolCall.args && typeof toolCall.args === "object" ? toolCall.args : {};

  if (FILE_TOOLS.has(toolName)) {
    return checkFileAccess(toolName, args.Path, payload.cwd);
  }
  if (toolName === "run_command") {
    return checkCommand(args.CommandLine, isPowerShell);
  }

  return { decision: "allow" };
}

function emitDecision({ decision, reason }) {
  const out = reason ? { decision, reason } : { decision };
  process.stdout.write(`${JSON.stringify(out)}\n`);
}

function main() {
  try {
    const raw = fs.readFileSync(0, "utf8").trim();
    const payload = raw ? JSON.parse(raw) : {};
    emitDecision(decide(payload));
  } catch (err) {
    process.stderr.write(`hook-antigravity-guard: warning: ${err?.message ?? String(err)}\n`);
    emitDecision({ decision: "allow" });
  }
}

const SCRIPT_NAME = path.basename(fileURLToPath(import.meta.url)).toLowerCase();
if (path.basename(process.argv[1] ?? "").toLowerCase() === SCRIPT_NAME) {
  main();
  process.exit(0);
}
