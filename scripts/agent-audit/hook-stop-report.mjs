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

function main() {
  try {
    const raw = readStdinUtf8().trim();
    const payload = raw ? JSON.parse(raw) : {};
    const transcriptPath = typeof payload.transcriptPath === "string" ? payload.transcriptPath : "";
    const brainDir = deriveBrainDir(transcriptPath);

    if (!brainDir) {
      process.stderr.write(
        "hook-stop-report: warning: could not resolve brain directory from transcriptPath or ANTIGRAVITY_BRAIN_DIR.\n",
      );
      allowStop();
      return;
    }

    const sinceIso = deriveSessionStartIso(transcriptPath);
    const args = [REPORT_SCRIPT, "--brain", brainDir, "--flag-mismatch", "--out", DEFAULT_OUT_FILE];
    if (sinceIso) {
      args.push("--since", sinceIso);
    }

    execFileSync(process.execPath, args, {
      cwd: REPO_ROOT,
      stdio: ["ignore", "ignore", "pipe"],
      timeout: 15_000,
    });
  } catch (err) {
    process.stderr.write(`hook-stop-report: warning: ${err?.message ?? String(err)}\n`);
  }

  allowStop();
}

main();
process.exit(0);
