#!/usr/bin/env node
/**
 * Antigravity `Stop` Hook Helper — Session Subagent Delegation Report
 *
 * Reads the Antigravity `Stop` hook JSON payload from stdin, derives the
 * brain directory and session start timestamp from `transcriptPath`, and
 * runs `scripts/agent-audit/delegation-report.mjs` for the current session.
 *
 * Output is written to `.dev/logs/session-delegation-report.md` (Git-ignored
 * via `.gitignore`), without touching `.dev/logs/delegations.md`.
 *
 * Guarantees:
 * - Zero external dependencies (Node built-ins only).
 * - Strictly read-only on transcript files.
 * - Fail-safe: catches all errors, logs warnings to stderr, outputs valid
 *   Stop hook JSON (`{"decision":"allow"}`), and always exits with code 0.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..", "..");
const REPORT_SCRIPT = path.join(SCRIPT_DIR, "delegation-report.mjs");
const DEFAULT_OUT_FILE = path.join(REPO_ROOT, ".dev", "logs", "session-delegation-report.md");
const DEFAULT_AUDIT_LOG_PATH = path.join(REPO_ROOT, ".dev", "logs", "pre-invoke-subagent.jsonl");

function allowStop() {
  process.stdout.write(`${JSON.stringify({ decision: "allow" })}\n`);
}

function readStdinUtf8() {
  try {
    return fs.readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

export function hasLoggedDelegation(conversationId, auditLogPath = DEFAULT_AUDIT_LOG_PATH) {
  if (typeof conversationId !== "string" || conversationId.trim() === "") {
    return false;
  }
  if (!fs.existsSync(auditLogPath)) {
    return false;
  }
  const content = fs.readFileSync(auditLogPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    try {
      const entry = JSON.parse(trimmed);
      if (entry && entry.conversationId === conversationId) {
        return true;
      }
    } catch {
      // Ignore malformed log line.
    }
  }
  return false;
}

function deriveBrainDir(transcriptPath) {
  if (typeof transcriptPath === "string" && transcriptPath.trim() !== "") {
    // Expected layout: <brain>/<conversationId>/.system_generated/logs/transcript.jsonl
    const resolved = path.resolve(transcriptPath);
    const logsDir = path.dirname(resolved);
    const sysGenDir = path.dirname(logsDir);
    const convDir = path.dirname(sysGenDir);
    const brainDir = path.dirname(convDir);
    if (fs.existsSync(brainDir) && fs.statSync(brainDir).isDirectory()) {
      return brainDir;
    }
  }
  const envBrain = process.env.ANTIGRAVITY_BRAIN_DIR || process.env.BRAIN_DIR || "";
  if (envBrain && fs.existsSync(envBrain) && fs.statSync(envBrain).isDirectory()) {
    return path.resolve(envBrain);
  }
  return null;
}

function deriveSessionStartIso(transcriptPath) {
  if (typeof transcriptPath !== "string" || !fs.existsSync(transcriptPath)) {
    return null;
  }
  const content = fs.readFileSync(transcriptPath, "utf8");
  const lines = content.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    try {
      const entry = JSON.parse(trimmed);
      if (typeof entry.created_at === "string" && !Number.isNaN(Date.parse(entry.created_at))) {
        return entry.created_at;
      }
    } catch {
      // Ignore malformed line and continue searching for the earliest valid timestamp.
    }
  }
  return null;
}

export function runStopReport(payload, options = {}) {
  const auditLogPath =
    options.auditLogPath ?? (process.env.ANTIGRAVITY_AUDIT_LOG || DEFAULT_AUDIT_LOG_PATH);
  const outFile = options.outFile ?? (process.env.ANTIGRAVITY_REPORT_OUT || DEFAULT_OUT_FILE);
  const execFileSyncFn = options.execFileSyncFn ?? execFileSync;
  const stderr = options.stderr ?? process.stderr;

  const conversationId =
    typeof payload?.conversationId === "string" ? payload.conversationId.trim() : "";
  if (conversationId !== "" && !hasLoggedDelegation(conversationId, auditLogPath)) {
    return { ran: false, skippedReason: "no-delegations" };
  }

  const transcriptPath = typeof payload?.transcriptPath === "string" ? payload.transcriptPath : "";
  const brainDir = deriveBrainDir(transcriptPath);

  if (!brainDir) {
    stderr.write(
      "hook-stop-report: warning: could not resolve brain directory from transcriptPath or ANTIGRAVITY_BRAIN_DIR.\n",
    );
    return { ran: false, skippedReason: "no-brain-dir" };
  }

  const sinceIso = deriveSessionStartIso(transcriptPath);
  const args = [REPORT_SCRIPT, "--brain", brainDir, "--flag-mismatch", "--out", outFile];
  if (sinceIso) {
    args.push("--since", sinceIso);
  }

  execFileSyncFn(process.execPath, args, {
    cwd: REPO_ROOT,
    stdio: ["ignore", "ignore", "pipe"],
    timeout: 15_000,
  });

  return { ran: true, brainDir, outFile, sinceIso };
}

function main() {
  try {
    const raw = readStdinUtf8().trim();
    const payload = raw ? JSON.parse(raw) : {};
    runStopReport(payload);
  } catch (err) {
    process.stderr.write(`hook-stop-report: warning: ${err?.message ?? String(err)}\n`);
  }

  allowStop();
}

const SCRIPT_NAME = path.basename(fileURLToPath(import.meta.url)).toLowerCase();
if (path.basename(process.argv[1] ?? "").toLowerCase() === SCRIPT_NAME) {
  main();
  process.exit(0);
}
