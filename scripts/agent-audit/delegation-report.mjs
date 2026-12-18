#!/usr/bin/env node
/**
 * Subagent Delegation Audit Report Generator
 *
 * Scans subagent transcripts from two harnesses and prints a Markdown report
 * + per-model summary. At least one source directory is required; both may be
 * given and are merged.
 *
 * - Antigravity: `transcript.jsonl` files under a brain directory.
 * - Claude Code: `<session>/subagents/agent-*.jsonl` (+ `agent-*.meta.json`)
 *   under a Claude project directory.
 *
 * Extracted for every subagent: observed model ID, token counts
 * (input / cache_read / output), duration, conversation or agent ID, start
 * timestamp, agent type. Prompt and message contents are never extracted or
 * printed (see "Claude transcripts" below).
 *
 * Usage:
 *   node scripts/agent-audit/delegation-report.mjs --brain <path> [options]
 *   node scripts/agent-audit/delegation-report.mjs --claude-dir <path> [options]
 *   ANTIGRAVITY_BRAIN_DIR=<path> node scripts/agent-audit/delegation-report.mjs [options]
 *
 * Options:
 *   --brain <dir>        Path to the Antigravity brain directory (or positional arg,
 *                        or env ANTIGRAVITY_BRAIN_DIR / BRAIN_DIR)
 *   --claude-dir <dir>   Claude Code project directory, e.g.
 *                        ~/.claude/projects/C--dev-ProjectElumia (or env CLAUDE_PROJECT_DIR)
 *   --since <ISO date>   Include only subagent transcripts starting at or after this ISO timestamp
 *   --out <file>         Write Markdown report to <file> instead of stdout
 *   --prices <file>      Optional JSON file with per-model USD rates per 1M tokens
 *                        (default checked if present: .dev/logs/model-prices.json).
 *                        Expected format:
 *                        {
 *                          "<model-id>": {
 *                            "inputPer1M": 0.10,
 *                            "cacheReadPer1M": 0.025,
 *                            "outputPer1M": 0.40
 *                          }
 *                        }
 *   --flag-mismatch      List delegations using a high-tier model with output_tokens < --max-output
 *                        and duration < --max-seconds (signals only, does not judge)
 *   --max-output <int>   Output token threshold for --flag-mismatch (default: 1000)
 *   --max-seconds <int>  Duration threshold in seconds for --flag-mismatch (default: 10)
 *   -h, --help           Show this help message
 *
 * Claude transcripts:
 * - Observed model = `message.model` of `assistant` entries (`<synthetic>` ignored).
 *   Entries sharing a `message.id` are streamed pieces of one API message with
 *   identical usage; they are counted once.
 * - Every assistant entry also carries an `advisorModel` field (observed:
 *   always `claude-opus-5-5`, whatever the subagent's model). It names the
 *   advisor configured for the session, not the model that produced the output,
 *   and never appears in `message.model`. It is deliberately NOT counted as a
 *   model used. The same string also appears inside tool-schema model enums.
 * - Requested model comes from `agent-*.meta.json` (`model`: an alias such as
 *   `opus` or a full ID); `pickedEffortModel` there is the parent session's
 *   model and is ignored.
 * - Output is restricted to identifier-shaped strings (/^[\w.:[\]-]{1,64}$/), so
 *   free text such as the `description` field of the meta file cannot leak.
 * - shortcut: cache_creation tokens are not reported (the price table has no
 *   cache-write rate); add a column and a price field if cost accuracy needs it.
 * - Risk: the transcript format is internal to Claude Code and may change.
 *
 * Guarantees:
 * - Zero external dependencies (Node built-ins only).
 * - Strictly read-only on transcript files.
 * - Writes nothing to disk unless `--out <file>` is explicitly provided.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const DEFAULT_PRICES_PATH = path.resolve(process.cwd(), ".dev", "logs", "model-prices.json");
const SENDER_REGEX = /\bsender=([0-9a-f-]{8,})\b/i;
const CONVERSATION_ID_REGEX = /"conversationId"\s*:\s*"([0-9a-f-]{8,})"/i;
const TASK_ID_REGEX = /\bTASK-\d{4}\b/i;

// Observed Antigravity alias -> resolved model ID mapping (docs/operations/harness/antigravity.md).
const OBSERVED_ALIAS_TO_MODEL = {
  flash_lite: "gemini-3.5-flash-lite",
  flash: "gemini-4-hydrogen-tiered-high",
  pro: "gemini-4-hydrogen-tiered-xhigh",
};

// High-tier model matcher for --flag-mismatch (excludes economy/lite models).
const LOW_TIER_MODEL_REGEX = /(flash[-_]?lite|\blite\b|\bmini\b|\bhaiku\b)/i;
const HIGH_TIER_MODEL_REGEX = /(\bpro\b|\bopus\b|\bcarbon\b|\bneon\b|tiered-xhigh|tiered-high|\bxhigh\b)/i;

const DEFAULT_MAX_OUTPUT_TOKENS = 1000;
const DEFAULT_MAX_SECONDS = 10;

function printUsage(stream = process.stdout) {
  stream.write(
    [
      "Usage:",
      "  node scripts/agent-audit/delegation-report.mjs --claude-dir <dir> [--since <ISO>] [--out <file>] [--flag-mismatch]",
      "  node scripts/agent-audit/delegation-report.mjs --brain <dir> [--since <ISO>] [--out <file>] [--prices <file>] [--flag-mismatch] [--max-output <int>] [--max-seconds <int>]",
      "  ANTIGRAVITY_BRAIN_DIR=<dir> node scripts/agent-audit/delegation-report.mjs [--since <ISO>] [--out <file>] [--flag-mismatch]",
      "",
      "Options:",
      "  --brain <dir>        Antigravity brain directory (or positional arg / env ANTIGRAVITY_BRAIN_DIR)",
      "  --claude-dir <dir>   Claude Code project directory (or env CLAUDE_PROJECT_DIR); may be combined with --brain",
      "  --since <ISO date>   Filter subagents with start timestamp >= ISO date",
      "  --out <file>         Write report to file (default: stdout)",
      "  --prices <file>      Optional local JSON price table (default if present: .dev/logs/model-prices.json)",
      "  --flag-mismatch      List high-tier delegations below output-token and duration thresholds",
      "  --max-output <int>   Output token threshold for --flag-mismatch (default: 1000)",
      "  --max-seconds <int>  Duration threshold in seconds for --flag-mismatch (default: 10)",
      "  -h, --help           Show help",
      "",
    ].join("\n"),
  );
}

function parsePositiveInt(raw, flagName) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error(`Invalid ${flagName} value "${raw}": expected a positive integer`);
  }
  return n;
}

function parseArgs(argv) {
  const opts = {
    brainDir: null,
    claudeDir: null,
    sinceRaw: null,
    sinceMs: null,
    outFile: null,
    pricesFile: null,
    pricesExplicit: false,
    flagMismatch: false,
    maxOutput: DEFAULT_MAX_OUTPUT_TOKENS,
    maxSeconds: DEFAULT_MAX_SECONDS,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (arg === "--brain") {
      opts.brainDir = argv[++i] ?? null;
    } else if (arg.startsWith("--brain=")) {
      opts.brainDir = arg.slice("--brain=".length);
    } else if (arg === "--claude-dir") {
      opts.claudeDir = argv[++i] ?? null;
    } else if (arg.startsWith("--claude-dir=")) {
      opts.claudeDir = arg.slice("--claude-dir=".length);
    } else if (arg === "--since") {
      opts.sinceRaw = argv[++i] ?? null;
    } else if (arg.startsWith("--since=")) {
      opts.sinceRaw = arg.slice("--since=".length);
    } else if (arg === "--out") {
      opts.outFile = argv[++i] ?? null;
    } else if (arg.startsWith("--out=")) {
      opts.outFile = arg.slice("--out=".length);
    } else if (arg === "--prices") {
      opts.pricesFile = argv[++i] ?? null;
      opts.pricesExplicit = true;
    } else if (arg.startsWith("--prices=")) {
      opts.pricesFile = arg.slice("--prices=".length);
      opts.pricesExplicit = true;
    } else if (arg === "--flag-mismatch") {
      opts.flagMismatch = true;
    } else if (arg === "--max-output") {
      opts.maxOutput = parsePositiveInt(argv[++i], "--max-output");
    } else if (arg.startsWith("--max-output=")) {
      opts.maxOutput = parsePositiveInt(arg.slice("--max-output=".length), "--max-output");
    } else if (arg === "--max-seconds") {
      opts.maxSeconds = parsePositiveInt(argv[++i], "--max-seconds");
    } else if (arg.startsWith("--max-seconds=")) {
      opts.maxSeconds = parsePositiveInt(arg.slice("--max-seconds=".length), "--max-seconds");
    } else if (!arg.startsWith("-") && !opts.brainDir) {
      opts.brainDir = arg;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!opts.brainDir && !opts.claudeDir) {
    opts.brainDir = process.env.ANTIGRAVITY_BRAIN_DIR || process.env.BRAIN_DIR || null;
    opts.claudeDir = process.env.CLAUDE_PROJECT_DIR || null;
  }

  if (opts.sinceRaw !== null) {
    const parsed = Date.parse(opts.sinceRaw);
    if (Number.isNaN(parsed)) {
      throw new Error(`Invalid --since ISO date: "${opts.sinceRaw}"`);
    }
    opts.sinceMs = parsed;
  }

  return opts;
}

function loadPrices(pricesFile, explicit) {
  const targetPath = explicit ? path.resolve(pricesFile) : DEFAULT_PRICES_PATH;
  if (!fs.existsSync(targetPath)) {
    if (explicit) {
      throw new Error(`Prices file not found: ${targetPath}`);
    }
    return null;
  }

  const raw = fs.readFileSync(targetPath, "utf8");
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Invalid prices JSON object in ${targetPath}`);
  }
  return parsed;
}

export function formatDuration(durationMs) {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) {
    return seconds === 0 ? `${minutes}m` : `${minutes}m ${seconds}s`;
  }
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return `${hours}h ${remMinutes}m ${seconds}s`;
}

function estimateCostUsd(model, inputTokens, cacheReadTokens, outputTokens, prices) {
  if (!prices) {
    return null;
  }
  const rate = prices[model];
  if (!rate || typeof rate !== "object") {
    return null;
  }
  const inRate = Number(rate.inputPer1M ?? 0);
  const cacheRate = Number(rate.cacheReadPer1M ?? 0);
  const outRate = Number(rate.outputPer1M ?? 0);
  if ([inRate, cacheRate, outRate].some((v) => Number.isNaN(v))) {
    return null;
  }
  return (
    (inputTokens * inRate + cacheReadTokens * cacheRate + outputTokens * outRate) /
    1_000_000
  );
}

function formatUsd(amount) {
  if (amount === null || Number.isNaN(amount)) {
    return "n/a";
  }
  return `$${amount.toFixed(4)}`;
}

/**
 * Parses a single transcript.jsonl file.
 * Returns null if the file is not a subagent transcript.
 */
function parseSubagentTranscript(conversationId, transcriptPath) {
  let content;
  try {
    content = fs.readFileSync(transcriptPath, "utf8");
  } catch (err) {
    process.stderr.write(`Warning: failed to read ${transcriptPath}: ${err.message}\n`);
    return null;
  }

  const lines = content.split(/\r?\n/);
  const entries = [];
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      continue;
    }
    try {
      entries.push(JSON.parse(trimmed));
    } catch (err) {
      process.stderr.write(
        `Warning: malformed JSON at ${transcriptPath}:${i + 1}: ${err.message}\n`,
      );
    }
  }

  if (entries.length === 0) {
    return null;
  }

  // Verified subagent signature: step 0 is a SYSTEM_MESSAGE carrying `sender=<parent-uuid>`.
  // Top-level user conversations start with source="USER_EXPLICIT", type="USER_INPUT".
  const first = entries[0];
  if (first.source !== "SYSTEM" || first.type !== "SYSTEM_MESSAGE") {
    return null;
  }
  const senderMatch = typeof first.content === "string" ? first.content.match(SENDER_REGEX) : null;
  if (!senderMatch) {
    return null;
  }

  const modelsSeen = [];
  const modelsSet = new Set();
  let inputTokens = 0;
  let cacheReadTokens = 0;
  let outputTokens = 0;
  let minTsMs = Infinity;
  let maxTsMs = -Infinity;
  let firstTsIso = null;

  for (const entry of entries) {
    if (typeof entry.created_at === "string") {
      const tsMs = Date.parse(entry.created_at);
      if (!Number.isNaN(tsMs)) {
        if (tsMs < minTsMs) {
          minTsMs = tsMs;
          firstTsIso = entry.created_at;
        }
        if (tsMs > maxTsMs) {
          maxTsMs = tsMs;
        }
      }
    }

    if (typeof entry.model === "string" && entry.model.trim() !== "") {
      const m = entry.model.trim();
      if (!modelsSet.has(m)) {
        modelsSet.add(m);
        modelsSeen.push(m);
      }
    }

    if (typeof entry.input_tokens === "number" && Number.isFinite(entry.input_tokens)) {
      inputTokens += entry.input_tokens;
    }
    if (typeof entry.cache_read_tokens === "number" && Number.isFinite(entry.cache_read_tokens)) {
      cacheReadTokens += entry.cache_read_tokens;
    }
    if (typeof entry.output_tokens === "number" && Number.isFinite(entry.output_tokens)) {
      outputTokens += entry.output_tokens;
    }
  }

  const hasModel = modelsSeen.length > 0;
  const durationMs =
    Number.isFinite(minTsMs) && Number.isFinite(maxTsMs) ? Math.max(0, maxTsMs - minTsMs) : 0;

  return {
    conversationId,
    parentId: senderMatch[1],
    timestamp: firstTsIso ?? "unknown",
    timestampMs: Number.isFinite(minTsMs) ? minTsMs : 0,
    durationMs,
    model: hasModel ? modelsSeen.join(", ") : "unknown",
    source: hasModel ? "VERIFIED" : "UNAVAILABLE",
    inputTokens,
    cacheReadTokens,
    outputTokens,
  };
}

function unwrapJsonString(value) {
  if (typeof value !== "string") {
    return value;
  }
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return value;
    }
  }
  return value;
}

function extractExplicitString(args, candidateKeys) {
  if (!args || typeof args !== "object") {
    return null;
  }
  for (const key of candidateKeys) {
    if (args[key] !== undefined && args[key] !== null) {
      const unwrapped = unwrapJsonString(args[key]);
      if (typeof unwrapped === "string" && unwrapped.trim() !== "") {
        return unwrapped.trim();
      }
    }
  }
  return null;
}

function extractTaskId(args) {
  const explicit = extractExplicitString(args, ["TaskId", "taskId", "task_id"]);
  if (explicit) {
    return explicit;
  }
  const role = extractExplicitString(args, ["Role", "role"]);
  if (role) {
    const m = role.match(TASK_ID_REGEX);
    if (m) {
      return m[0].toUpperCase();
    }
  }
  const prompt = extractExplicitString(args, ["Prompt", "prompt"]);
  if (prompt) {
    const m = prompt.match(TASK_ID_REGEX);
    if (m) {
      return m[0].toUpperCase();
    }
  }
  return "";
}

function extractTaskCategory(args) {
  const explicit = extractExplicitString(args, [
    "TaskCategory",
    "taskCategory",
    "task_category",
    "Category",
    "category",
  ]);
  return explicit ?? "n/d";
}

function parseTranscriptEntries(transcriptPath) {
  let content;
  try {
    content = fs.readFileSync(transcriptPath, "utf8");
  } catch (err) {
    process.stderr.write(`Warning: failed to read ${transcriptPath}: ${err.message}\n`);
    return null;
  }

  const lines = content.split(/\r?\n/);
  const entries = [];
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      continue;
    }
    try {
      entries.push(JSON.parse(trimmed));
    } catch (err) {
      process.stderr.write(
        `Warning: malformed JSON at ${transcriptPath}:${i + 1}: ${err.message}\n`,
      );
    }
  }
  return entries;
}

/**
 * Indexes invoke_subagent calls in a parent transcript by spawned conversationId.
 * Strictly read-only.
 */
function indexParentTranscript(brainDir, parentId, cache) {
  if (cache.has(parentId)) {
    return cache.get(parentId);
  }

  const parentPath = path.join(
    brainDir,
    parentId,
    ".system_generated",
    "logs",
    "transcript.jsonl",
  );
  if (!fs.existsSync(parentPath)) {
    const miss = { status: "missing_parent", map: new Map() };
    cache.set(parentId, miss);
    return miss;
  }

  const entries = parseTranscriptEntries(parentPath);
  if (!entries) {
    const errRes = { status: "unreadable_parent", map: new Map() };
    cache.set(parentId, errRes);
    return errRes;
  }

  const map = new Map();

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (entry.type !== "PLANNER_RESPONSE" || !Array.isArray(entry.tool_calls)) {
      continue;
    }

    const subIndices = [];
    for (let k = 0; k < entry.tool_calls.length; k += 1) {
      if (entry.tool_calls[k]?.name === "invoke_subagent") {
        subIndices.push(k);
      }
    }
    if (subIndices.length === 0) {
      continue;
    }

    const toolResults = [];
    for (let j = i + 1; j < entries.length; j += 1) {
      const next = entries[j];
      if (next.type === "PLANNER_RESPONSE" || next.type === "USER_INPUT") {
        break;
      }
      if (next.source === "MODEL") {
        toolResults.push(next);
      }
    }

    const createdResults = toolResults.filter(
      (r) => typeof r.content === "string" && r.content.includes("Created the following subagent:"),
    );

    const recordInvocation = (tc, res) => {
      if (!res || typeof res.content !== "string") {
        return;
      }
      const match = res.content.match(CONVERSATION_ID_REGEX);
      if (!match) {
        return;
      }
      const cid = match[1];
      const args = tc.args && typeof tc.args === "object" ? tc.args : {};
      const requestedModelRaw = extractExplicitString(args, ["Model", "model"]);
      map.set(cid, {
        parentModel: typeof entry.model === "string" ? entry.model.trim() : null,
        requestedModel: requestedModelRaw ?? "omitted (inherit)",
        requestedModelRaw,
        subagentType: extractExplicitString(args, ["TypeName", "typeName", "type_name"]) ?? "",
        taskId: extractTaskId(args),
        taskCategory: extractTaskCategory(args),
      });
    };

    if (createdResults.length === subIndices.length) {
      for (let idx = 0; idx < subIndices.length; idx += 1) {
        recordInvocation(entry.tool_calls[subIndices[idx]], createdResults[idx]);
      }
    } else {
      for (const k of subIndices) {
        recordInvocation(entry.tool_calls[k], toolResults[k]);
      }
    }
  }

  const result = { status: "ok", map };
  cache.set(parentId, result);
  return result;
}

function evaluateModelMismatch(requestedModelRaw, parentModel, observedModel) {
  if (!observedModel || observedModel === "unknown") {
    return { mismatch: false, reason: "" };
  }

  // Omitted or explicit "inherit" resolves to parentModel.
  if (!requestedModelRaw || requestedModelRaw === "inherit") {
    if (!parentModel) {
      return { mismatch: false, reason: "" };
    }
    if (observedModel !== parentModel) {
      return {
        mismatch: true,
        reason: `expected parent model ${parentModel}, observed ${observedModel}`,
      };
    }
    return { mismatch: false, reason: "" };
  }

  const expected = OBSERVED_ALIAS_TO_MODEL[requestedModelRaw] ?? requestedModelRaw;
  if (observedModel !== expected) {
    return {
      mismatch: true,
      reason: `requested ${requestedModelRaw} (expected ${expected}), observed ${observedModel}`,
    };
  }
  return { mismatch: false, reason: "" };
}

function isHighTierModel(model) {
  if (!model || model === "unknown") {
    return false;
  }
  if (LOW_TIER_MODEL_REGEX.test(model)) {
    return false;
  }
  return HIGH_TIER_MODEL_REGEX.test(model);
}

function evaluateSuspiciousDelegation(record, opts) {
  if (!isHighTierModel(record.model)) {
    return null;
  }
  const durationSec = Math.max(0, Math.round(record.durationMs / 1000));
  if (record.outputTokens < opts.maxOutput && durationSec < opts.maxSeconds) {
    return {
      record,
      durationSec,
      reason: `high-tier model (${record.model}) with output_tokens=${record.outputTokens} (< ${opts.maxOutput}) and duration=${durationSec}s (< ${opts.maxSeconds}s)`,
    };
  }
  return null;
}

const SAFE_ID_REGEX = /^[\w.:[\]-]{1,64}$/;

/** Returns the value only if it is a short identifier-shaped string, else null. */
function safeId(value) {
  return typeof value === "string" && SAFE_ID_REGEX.test(value) ? value : null;
}

function readJsonLines(filePath) {
  let content;
  try {
    content = fs.readFileSync(filePath, "utf8");
  } catch (err) {
    process.stderr.write(`Warning: failed to read ${filePath}: ${err.message}\n`);
    return [];
  }
  const entries = [];
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      continue;
    }
    try {
      entries.push(JSON.parse(trimmed));
    } catch (err) {
      process.stderr.write(`Warning: malformed JSON at ${filePath}:${i + 1}: ${err.message}\n`);
    }
  }
  return entries;
}

/** A requested alias ("opus") or full ID matches an observed ID if equal or contained in it. */
function evaluateClaudeModelMismatch(requestedModelRaw, observedModel) {
  if (
    !requestedModelRaw ||
    requestedModelRaw === "inherit" ||
    !observedModel ||
    observedModel === "unknown"
  ) {
    return { mismatch: false, reason: "" };
  }
  if (observedModel === requestedModelRaw || observedModel.includes(requestedModelRaw)) {
    return { mismatch: false, reason: "" };
  }
  return {
    mismatch: true,
    reason: `requested ${requestedModelRaw}, observed ${observedModel}`,
  };
}

/**
 * Parses one Claude subagent transcript (+ sibling .meta.json).
 * Only metadata is read: timestamps, message.model, message.id, usage counters.
 */
export function readClaudeSubagentMeta(transcriptPath) {
  const metaPath = transcriptPath.replace(/\.jsonl$/, ".meta.json");
  if (fs.existsSync(metaPath)) {
    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
      return meta && typeof meta === "object" ? meta : {};
    } catch (err) {
      process.stderr.write(`Warning: malformed meta file ${metaPath}: ${err.name}\n`);
    }
  }
  return {};
}

export function parseClaudeSubagent(sessionId, transcriptPath) {
  const entries = readJsonLines(transcriptPath);
  if (entries.length === 0) {
    return null;
  }

  const meta = readClaudeSubagentMeta(transcriptPath);

  const modelsSeen = [];
  const seenMessageIds = new Set();
  let inputTokens = 0;
  let cacheReadTokens = 0;
  let outputTokens = 0;
  let minTsMs = Infinity;
  let maxTsMs = -Infinity;
  let firstTsIso = null;
  let agentId = null;

  // Subagent transcripts begin with inherited entries (e.g. `attachment`) stamped with the
  // parent session's start; the real start is the first `user` entry (the prompt).
  const firstUser = entries.find((e) => e.type === "user" && Number.isFinite(Date.parse(e.timestamp)));
  const startMs = firstUser ? Date.parse(firstUser.timestamp) : null;

  for (const entry of entries) {
    if (agentId === null) {
      agentId = safeId(entry.agentId);
    }
    if (typeof entry.timestamp === "string") {
      const tsMs = Date.parse(entry.timestamp);
      if (!Number.isNaN(tsMs) && (startMs === null || tsMs >= startMs)) {
        if (tsMs < minTsMs) {
          minTsMs = tsMs;
          firstTsIso = entry.timestamp;
        }
        if (tsMs > maxTsMs) {
          maxTsMs = tsMs;
        }
      }
    }

    if (entry.type !== "assistant" || !entry.message || typeof entry.message !== "object") {
      continue;
    }
    const model = safeId(entry.message.model);
    if (model && model !== "<synthetic>" && !modelsSeen.includes(model)) {
      modelsSeen.push(model);
    }

    const messageId = entry.message.id;
    if (typeof messageId === "string") {
      if (seenMessageIds.has(messageId)) {
        continue; // streamed piece of an already counted API message
      }
      seenMessageIds.add(messageId);
    }
    const usage = entry.message.usage;
    if (usage && typeof usage === "object") {
      const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
      inputTokens += num(usage.input_tokens);
      cacheReadTokens += num(usage.cache_read_input_tokens);
      outputTokens += num(usage.output_tokens);
    }
  }

  const hasModel = modelsSeen.length > 0;
  const model = hasModel ? modelsSeen.join(", ") : "unknown";
  const requestedRaw = safeId(meta.model);
  const mismatchInfo = evaluateClaudeModelMismatch(requestedRaw, model);
  const fallbackId = safeId(path.basename(transcriptPath, ".jsonl").replace(/^agent-/, ""));

  return {
    harness: "claude",
    conversationId: agentId ?? fallbackId ?? "unknown",
    parentId: safeId(sessionId) ?? "unknown",
    timestamp: firstTsIso ?? "unknown",
    timestampMs: Number.isFinite(minTsMs) ? minTsMs : 0,
    durationMs: Number.isFinite(minTsMs) && Number.isFinite(maxTsMs) ? maxTsMs - minTsMs : 0,
    model,
    source: hasModel ? "VERIFIED" : "UNAVAILABLE",
    inputTokens,
    cacheReadTokens,
    outputTokens,
    joined: true,
    joinFailureReason: null,
    requestedModel: requestedRaw ?? "omitted (inherit)",
    subagentType: safeId(meta.agentType) ?? "",
    taskId: "",
    taskCategory: "",
    modelMismatch: mismatchInfo.mismatch,
    modelMismatchReason: mismatchInfo.reason,
  };
}

function scanClaudeDir(claudeDir, sinceMs) {
  const resolved = path.resolve(claudeDir);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`Claude project directory does not exist or is not a directory: ${resolved}`);
  }

  const records = [];
  for (const session of fs.readdirSync(resolved, { withFileTypes: true })) {
    if (!session.isDirectory()) {
      continue;
    }
    const subDir = path.join(resolved, session.name, "subagents");
    if (!fs.existsSync(subDir)) {
      continue;
    }
    for (const file of fs.readdirSync(subDir)) {
      if (!/^agent-.+\.jsonl$/.test(file)) {
        continue;
      }
      const record = parseClaudeSubagent(session.name, path.join(subDir, file));
      if (!record || (sinceMs !== null && record.timestampMs < sinceMs)) {
        continue;
      }
      records.push(record);
    }
  }
  return records;
}

function scanBrainDir(brainDir, sinceMs) {
  const resolved = path.resolve(brainDir);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`Brain directory does not exist or is not a directory: ${resolved}`);
  }

  const dirents = fs.readdirSync(resolved, { withFileTypes: true });
  const records = [];
  const parentCache = new Map();

  for (const dirent of dirents) {
    if (!dirent.isDirectory()) {
      continue;
    }
    const transcriptPath = path.join(
      resolved,
      dirent.name,
      ".system_generated",
      "logs",
      "transcript.jsonl",
    );
    if (!fs.existsSync(transcriptPath)) {
      continue;
    }

    const record = parseSubagentTranscript(dirent.name, transcriptPath);
    if (!record) {
      continue;
    }
    if (sinceMs !== null && record.timestampMs < sinceMs) {
      continue;
    }

    const parentIndex = indexParentTranscript(resolved, record.parentId, parentCache);
    const parentInfo = parentIndex.map.get(record.conversationId) ?? null;

    if (parentInfo) {
      const mismatchInfo = evaluateModelMismatch(
        parentInfo.requestedModelRaw,
        parentInfo.parentModel,
        record.model,
      );
      record.joined = true;
      record.joinFailureReason = null;
      record.requestedModel = parentInfo.requestedModel;
      record.subagentType = parentInfo.subagentType;
      record.taskId = parentInfo.taskId;
      record.taskCategory = parentInfo.taskCategory;
      record.modelMismatch = mismatchInfo.mismatch;
      record.modelMismatchReason = mismatchInfo.reason;
    } else {
      record.joined = false;
      record.joinFailureReason =
        parentIndex.status === "ok" ? "invocation_not_found_in_parent" : parentIndex.status;
      record.requestedModel = "";
      record.subagentType = "";
      record.taskId = "";
      record.taskCategory = "";
      record.modelMismatch = false;
      record.modelMismatchReason = "";
    }

    record.harness = "antigravity";
    records.push(record);
  }

  return records;
}

function sortRecords(records) {
  records.sort((a, b) => {
    if (a.timestampMs !== b.timestampMs) {
      return a.timestampMs - b.timestampMs;
    }
    return a.conversationId.localeCompare(b.conversationId);
  });
  return records;
}

function formatOptionalCodeCell(value) {
  return value ? `\`${value}\`` : "";
}

function renderMarkdown(records, opts, prices) {
  const includeCost = prices !== null;
  const lines = [];
  const joinedCount = records.filter((r) => r.joined).length;
  const unjoinedCount = records.length - joinedCount;
  const mismatchRecords = records.filter((r) => r.modelMismatch);

  lines.push("# Subagent Delegation Audit Report");
  lines.push("");
  lines.push(`- **Generated (UTC):** \`${new Date().toISOString().replace(/\.\d{3}Z$/, "Z")}\``);
  if (opts.sinceRaw) {
    lines.push(`- **Filter (\`--since\`):** \`${opts.sinceRaw}\``);
  }
  lines.push(`- **Subagent transcripts matched:** ${records.length}`);
  lines.push(`- **Parent join:** ${joinedCount} joined, ${unjoinedCount} unjoined`);
  lines.push(`- **Requested vs observed model mismatches:** ${mismatchRecords.length}`);
  lines.push("");

  lines.push("## Delegations");
  lines.push("");

  if (records.length === 0) {
    lines.push("_No matching subagent transcripts found._");
    lines.push("");
    return `${lines.join("\n")}\n`;
  }

  const detailHeader = [
    "Timestamp (UTC)",
    "Observed model",
    "Source",
    "Tokens (in/cache/out)",
    "Duration",
    "Conversation ID",
  ];
  if (includeCost) {
    detailHeader.push("Est. Cost (USD)");
  }
  detailHeader.push(
    "Requested model",
    "Subagent",
    "Task ID",
    "Task category",
    "Model mismatch",
    "Harness",
  );

  lines.push(`| ${detailHeader.join(" | ")} |`);
  lines.push(`| ${detailHeader.map(() => ":---").join(" | ")} |`);

  const byModel = new Map();

  for (const r of records) {
    const cost = includeCost
      ? estimateCostUsd(r.model, r.inputTokens, r.cacheReadTokens, r.outputTokens, prices)
      : null;

    const row = [
      `\`${r.timestamp}\``,
      `\`${r.model}\``,
      `\`${r.source}\``,
      `\`${r.inputTokens}/${r.cacheReadTokens}/${r.outputTokens}\``,
      `\`${formatDuration(r.durationMs)}\``,
      `\`${r.conversationId}\``,
    ];
    if (includeCost) {
      row.push(`\`${formatUsd(cost)}\``);
    }
    row.push(
      formatOptionalCodeCell(r.requestedModel),
      formatOptionalCodeCell(r.subagentType),
      formatOptionalCodeCell(r.taskId),
      formatOptionalCodeCell(r.taskCategory),
      r.modelMismatch ? `\`MISMATCH: ${r.modelMismatchReason}\`` : "",
      `\`${r.harness}\``,
    );
    lines.push(`| ${row.join(" | ")} |`);

    if (!byModel.has(r.model)) {
      byModel.set(r.model, {
        model: r.model,
        count: 0,
        inputTokens: 0,
        cacheReadTokens: 0,
        outputTokens: 0,
        durationMs: 0,
        costUsd: 0,
        hasMissingCost: false,
      });
    }
    const agg = byModel.get(r.model);
    agg.count += 1;
    agg.inputTokens += r.inputTokens;
    agg.cacheReadTokens += r.cacheReadTokens;
    agg.outputTokens += r.outputTokens;
    agg.durationMs += r.durationMs;
    if (includeCost) {
      if (cost === null) {
        agg.hasMissingCost = true;
      } else {
        agg.costUsd += cost;
      }
    }
  }

  if (mismatchRecords.length > 0) {
    lines.push("");
    lines.push("## Requested vs Observed Model Mismatches");
    lines.push("");
    lines.push("| Timestamp (UTC) | Conversation ID | Requested model | Observed model | Details |");
    lines.push("| :--- | :--- | :--- | :--- | :--- |");
    for (const r of mismatchRecords) {
      lines.push(
        `| \`${r.timestamp}\` | \`${r.conversationId}\` | \`${r.requestedModel}\` | \`${r.model}\` | ${r.modelMismatchReason} |`,
      );
    }
  }

  if (opts.flagMismatch) {
    const flagged = records
      .map((r) => evaluateSuspiciousDelegation(r, opts))
      .filter((item) => item !== null);

    lines.push("");
    lines.push("## Flagged Delegations (`--flag-mismatch`)");
    lines.push("");
    lines.push(
      `- **Thresholds:** \`output_tokens < ${opts.maxOutput}\` and \`duration < ${opts.maxSeconds}s\` on high-tier models`,
    );
    lines.push(`- **Flagged count:** ${flagged.length}`);
    lines.push("");

    if (flagged.length === 0) {
      lines.push("_No delegations matched the flag thresholds._");
    } else {
      lines.push(
        "| Timestamp (UTC) | Observed model | Requested model | Subagent | Task ID | Output tokens | Duration | Conversation ID | Reason |",
      );
      lines.push("| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |");
      for (const item of flagged) {
        const r = item.record;
        lines.push(
          `| \`${r.timestamp}\` | \`${r.model}\` | ${formatOptionalCodeCell(r.requestedModel)} | ${formatOptionalCodeCell(r.subagentType)} | ${formatOptionalCodeCell(r.taskId)} | \`${r.outputTokens}\` | \`${formatDuration(r.durationMs)}\` | \`${r.conversationId}\` | ${item.reason} |`,
        );
      }
    }
  }

  lines.push("");
  lines.push("## Summary by Model");
  lines.push("");

  const summaryHeader = [
    "Observed model",
    "Delegations",
    "Input tokens",
    "Cache read tokens",
    "Output tokens",
    "Total duration",
  ];
  if (includeCost) {
    summaryHeader.push("Est. Cost (USD)");
  }
  lines.push(`| ${summaryHeader.join(" | ")} |`);
  lines.push(`| ${summaryHeader.map(() => ":---").join(" | ")} |`);

  const sortedModels = [...byModel.values()].sort((a, b) => a.model.localeCompare(b.model));
  let totalCount = 0;
  let totalIn = 0;
  let totalCache = 0;
  let totalOut = 0;
  let totalDurationMs = 0;
  let totalCost = 0;
  let anyMissingCost = false;

  for (const agg of sortedModels) {
    totalCount += agg.count;
    totalIn += agg.inputTokens;
    totalCache += agg.cacheReadTokens;
    totalOut += agg.outputTokens;
    totalDurationMs += agg.durationMs;
    if (includeCost) {
      if (agg.hasMissingCost) {
        anyMissingCost = true;
      } else {
        totalCost += agg.costUsd;
      }
    }

    const row = [
      `\`${agg.model}\``,
      `${agg.count}`,
      `${agg.inputTokens}`,
      `${agg.cacheReadTokens}`,
      `${agg.outputTokens}`,
      `\`${formatDuration(agg.durationMs)}\``,
    ];
    if (includeCost) {
      row.push(`\`${agg.hasMissingCost ? "n/a" : formatUsd(agg.costUsd)}\``);
    }
    lines.push(`| ${row.join(" | ")} |`);
  }

  const totalRow = [
    "**Total**",
    `**${totalCount}**`,
    `**${totalIn}**`,
    `**${totalCache}**`,
    `**${totalOut}**`,
    `**\`${formatDuration(totalDurationMs)}\`**`,
  ];
  if (includeCost) {
    totalRow.push(`**\`${anyMissingCost ? "partial/n/a" : formatUsd(totalCost)}\`**`);
  }
  lines.push(`| ${totalRow.join(" | ")} |`);
  lines.push("");

  return `${lines.join("\n")}\n`;
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n\n`);
    printUsage(process.stderr);
    process.exit(1);
  }

  if (opts.help) {
    printUsage(process.stdout);
    process.exit(0);
  }

  if (!opts.brainDir && !opts.claudeDir) {
    process.stderr.write(
      "Error: missing source directory. Pass --brain <dir> (or set ANTIGRAVITY_BRAIN_DIR) and/or --claude-dir <dir> (or set CLAUDE_PROJECT_DIR).\n\n",
    );
    printUsage(process.stderr);
    process.exit(1);
  }

  let prices;
  try {
    prices = loadPrices(opts.pricesFile, opts.pricesExplicit);
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  }

  let records;
  try {
    records = [];
    if (opts.brainDir) {
      records.push(...scanBrainDir(opts.brainDir, opts.sinceMs));
    }
    if (opts.claudeDir) {
      records.push(...scanClaudeDir(opts.claudeDir, opts.sinceMs));
    }
    sortRecords(records);
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    process.exit(1);
  }

  const markdown = renderMarkdown(records, opts, prices);

  if (opts.outFile) {
    const outPath = path.resolve(opts.outFile);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, markdown, "utf8");
  } else {
    process.stdout.write(markdown);
  }
}

// Run the CLI only when executed directly, so other scripts can import the parser.
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
