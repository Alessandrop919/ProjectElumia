#!/usr/bin/env node
/**
 * Antigravity `PreToolUse` Hook Helper — `invoke_subagent` Audit & Optional Guard
 *
 * Reads the Antigravity `PreToolUse` hook JSON payload from stdin for
 * `invoke_subagent` calls, appends a metadata-only JSONL entry to
 * `.dev/logs/pre-invoke-subagent.jsonl` (Git-ignored via `.gitignore`), and
 * returns a `PreToolUse` JSON decision on stdout.
 *
 * Modes:
 * - Default (warning/log mode): ALWAYS emits `{"decision": "allow"}` (with a
 *   warning `reason` when `Model` is omitted) and ALWAYS exits with code 0.
 * - Opt-in blocking mode (`--enforce`): emits `{"decision": "deny", "reason": "..."}`
 *   with exit code 0 when `toolCall.args.Model` is omitted/empty. Still fails
 *   open (`allow`, exit 0) on unexpected script errors.
 *
 * Guarantees:
 * - Zero external dependencies (Node built-ins only).
 * - Never logs `Prompt` contents (metadata only: timestamp, conversationId,
 *   parent modelName, TypeName, Role, Model, mode, decision).
 * - Always exits with code 0 in warning mode.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..", "..");
const AUDIT_LOG_PATH = path.join(REPO_ROOT, ".dev", "logs", "pre-invoke-subagent.jsonl");

function emitDecision(decision, reason) {
  const out = reason ? { decision, reason } : { decision };
  process.stdout.write(`${JSON.stringify(out)}\n`);
}

function readStdinUtf8() {
  try {
    return fs.readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

function appendAuditLine(record) {
  fs.mkdirSync(path.dirname(AUDIT_LOG_PATH), { recursive: true });
  fs.appendFileSync(AUDIT_LOG_PATH, `${JSON.stringify(record)}\n`, "utf8");
}

function main() {
  const enforce = process.argv.includes("--enforce");

  try {
    const raw = readStdinUtf8().trim();
    const payload = raw ? JSON.parse(raw) : {};
    const toolCall = payload?.toolCall && typeof payload.toolCall === "object" ? payload.toolCall : {};
    const args = toolCall?.args && typeof toolCall.args === "object" ? toolCall.args : {};

    const requestedModel =
      typeof args.Model === "string" && args.Model.trim() !== "" ? args.Model.trim() : null;
    const typeName = typeof args.TypeName === "string" ? args.TypeName.trim() : "";
    const role = typeof args.Role === "string" ? args.Role.trim() : "";

    const missingModel = requestedModel === null;
    const decision = enforce && missingModel ? "deny" : "allow";
    const reason = missingModel
      ? enforce
        ? "Blocked by pre-invoke-subagent hook: explicit Model parameter is required per docs/operations/MODEL_ROUTING.md."
        : "Warning: invoke_subagent called without explicit Model parameter (implicit inherit)."
      : undefined;

    try {
      appendAuditLine({
        timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
        conversationId: typeof payload.conversationId === "string" ? payload.conversationId : "",
        parentModelName: typeof payload.modelName === "string" ? payload.modelName : "",
        toolName: typeof toolCall.name === "string" ? toolCall.name : "",
        subagentType: typeName,
        role,
        requestedModel: requestedModel ?? "omitted",
        mode: enforce ? "enforce" : "warning",
        decision,
      });
    } catch (logErr) {
      process.stderr.write(
        `hook-pre-invoke-subagent: warning: failed to append audit log: ${logErr?.message ?? String(logErr)}\n`,
      );
    }

    emitDecision(decision, reason);
  } catch (err) {
    process.stderr.write(`hook-pre-invoke-subagent: warning: ${err?.message ?? String(err)}\n`);
    emitDecision("allow");
  }
}

main();
process.exit(0);
