#!/usr/bin/env node
/**
 * Claude Code `SubagentStop` hook: upserts one metadata row per
 * subagent to `<project>/.dev/logs/delegations.md` (Git-ignored).
 *
 * Reads the hook JSON from stdin (`agent_type`, `agent_id`, `session_id`,
 * `agent_transcript_path`, `transcript_path`, `cwd`) and reuses
 * `parseClaudeSubagent` from `delegation-report.mjs`. When
 * `agent_transcript_path` is absent, the subagent transcript path is derived
 * from `transcript_path`; when no record can be parsed, the agent type and
 * requested model fall back to the sibling `.meta.json`. Only identifiers, the observed `message.model`,
 * token counters and duration are written; prompt, response, tool content and
 * `last_assistant_message` are never read into the log. From the meta `description`
 * only the first `TASK-NNNN` match is kept, as the Task ID.
 *
 * Guarantees:
 * - Zero external dependencies (Node built-ins only).
 * - Fail-safe: catches everything, prints nothing to stdout and always exits 0
 *   (exit code 2 or stdout JSON would change how the subagent stops).
 * - A stop event with neither an `agent_type` nor an existing transcript or
 *   `.meta.json` file is not an attributable delegation and writes no row.
 * - A missing or unreadable transcript is logged as `unknown` / `UNAVAILABLE`;
 *   an agent type that cannot be attributed is logged as `unknown`.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const HEADER = [
  "# Subagent Delegations Log",
  "",
  "Operational audit log of subagent delegations (local only, excluded from Git via `.gitignore`).",
  "",
  "| Timestamp (UTC) | Task ID | Parent | Subagent | Requested Model | Observed model | Source | Tokens (in/cache/out) | Duration | Conversation ID |",
  "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
  "",
].join("\n");

/** Keeps identifier characters only, so a value cannot break out of its table cell. */
function cell(value, fallback = "") {
  const clean = typeof value === "string" ? value.replace(/[^\w.:[\]-]/g, "_").slice(0, 64) : "";
  return clean ? `\`${clean}\`` : fallback;
}

/**
 * Resolves the subagent transcript: the payload path when given, else derived from the main
 * transcript (`<dir>/<session>/subagents/agent-<id>.jsonl`).
 */
function resolveTranscriptPath(input) {
  if (typeof input.agent_transcript_path === "string" && input.agent_transcript_path) {
    return input.agent_transcript_path;
  }
  if (
    typeof input.transcript_path === "string" && input.transcript_path &&
    typeof input.session_id === "string" && /^[\w-]+$/.test(input.session_id) &&
    typeof input.agent_id === "string" && /^[\w-]+$/.test(input.agent_id)
  ) {
    return path.join(
      path.dirname(input.transcript_path), input.session_id, "subagents", `agent-${input.agent_id}.jsonl`,
    );
  }
  return "";
}

function buildRow(input, { formatDuration, parseClaudeSubagent, readClaudeSubagentMeta }) {
  const transcriptPath = resolveTranscriptPath(input);
  const hasFiles = transcriptPath !== "" &&
    (fs.existsSync(transcriptPath) || fs.existsSync(transcriptPath.replace(/\.jsonl$/, ".meta.json")));
  if (!input.agent_type && !hasFiles) {
    return null;
  }
  let record = null;
  let meta = {};
  if (transcriptPath) {
    try {
      record = parseClaudeSubagent(input.session_id, transcriptPath);
    } catch {
      record = null;
    }
    // Names the task, and the agent type and model if the transcript is not flushed yet.
    try {
      meta = readClaudeSubagentMeta(transcriptPath);
    } catch {
      meta = {};
    }
  }
  const taskId = typeof meta.description === "string" ? meta.description.match(/\bTASK-\d{4}\b/)?.[0] : undefined;
  const requested = record?.requestedModel ?? (typeof meta.model === "string" ? meta.model : undefined);

  const timestamp = record?.timestamp && record.timestamp !== "unknown"
    ? record.timestamp
    : new Date().toISOString();
  const verified = record?.source === "VERIFIED";
  const model = verified ? record.model : "unknown";
  const tokens = record
    ? `${record.inputTokens}/${record.cacheReadTokens}/${record.outputTokens}`
    : "n/a";
  const duration = record ? formatDuration(record.durationMs) : "n/a";

  return `| ${[
    cell(timestamp),
    cell(taskId),
    cell(input.session_id),
    cell(input.agent_type) || cell(record?.subagentType) || cell(meta.agentType) || "`unknown`",
    requested === "omitted (inherit)" ? "`omitted (inherit)`" : cell(requested),
    cell(model),
    verified ? "`VERIFIED`" : "`UNAVAILABLE`",
    `\`${tokens}\``,
    `\`${duration}\``,
    cell(input.agent_id) || cell(record?.conversationId),
  ].join(" | ")} |`;
}

/**
 * SubagentStop fires more than once per subagent (after each turn, again on resume) and the
 * parser yields cumulative totals, so a row with the same agent ID is replaced in place.
 * shortcut: read-modify-write without locking; two simultaneous stops can lose one update.
 * Upgrade trigger: a lost or duplicated row seen in practice -> write via temp file + rename.
 */
function upsertRow(projectDir, row) {
  const logFile = path.join(projectDir, ".dev", "logs", "delegations.md");
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  try {
    fs.writeFileSync(logFile, HEADER, { encoding: "utf8", flag: "wx" });
  } catch (err) {
    if (err?.code !== "EEXIST") {
      throw err;
    }
  }
  const idCell = row.slice(0, -2).split(" | ").pop();
  const lines = fs.readFileSync(logFile, "utf8").split("\n");
  const suffix = ` | ${idCell} |`;
  const at = idCell ? lines.findIndex((l) => l.startsWith("| ") && l.endsWith(suffix)) : -1;
  if (at >= 0) {
    lines[at] = row;
    fs.writeFileSync(logFile, lines.join("\n"), "utf8");
  } else {
    fs.appendFileSync(logFile, `${row}\n`, "utf8");
  }
}

async function main() {
  try {
    const raw = fs.readFileSync(0, "utf8").trim();
    const input = raw ? JSON.parse(raw) : null;
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return;
    }
    const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd;
    if (typeof projectDir !== "string" || projectDir === "") {
      return;
    }
    const parser = await import("./delegation-report.mjs");
    const row = buildRow(input, parser);
    if (row !== null) {
      upsertRow(path.resolve(projectDir), row);
    }
  } catch (err) {
    // Never print err.message: JSON.parse messages can quote input content.
    process.stderr.write(`hook-subagent-stop-log: warning: ${err?.name ?? "error"}\n`);
  }
}

await main();
process.exit(0);
