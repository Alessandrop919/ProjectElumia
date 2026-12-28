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
 *   with exit code 0 when `toolCall.args.Model` is omitted/empty, or when any
 *   subagent requests a Carbon model (or `inherit` while the parent session
 *   runs on Carbon). Still fails open (`allow`, exit 0) on unexpected script
 *   errors.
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

const CARBON_MODEL_REGEX = /\bcarbon\b/i;

export function isCarbonModel(requestedModel, parentModelName) {
  if (!requestedModel) return false;
  if (CARBON_MODEL_REGEX.test(requestedModel)) return true;
  if (requestedModel.toLowerCase() === "inherit" && CARBON_MODEL_REGEX.test(parentModelName)) {
    return true;
  }
  return false;
}

export function evaluateSubagentCall(payload, enforce = false) {
  const toolCall = payload?.toolCall && typeof payload.toolCall === "object" ? payload.toolCall : {};
  const args = toolCall?.args && typeof toolCall.args === "object" ? toolCall.args : {};

  const requestedModel =
    typeof args.Model === "string" && args.Model.trim() !== "" ? args.Model.trim() : null;
  const typeName = typeof args.TypeName === "string" ? args.TypeName.trim() : "";
  const role = typeof args.Role === "string" ? args.Role.trim() : "";
  const parentModelName = typeof payload?.modelName === "string" ? payload.modelName : "";

  const missingModel = requestedModel === null;
  const carbonBlocked = !missingModel && isCarbonModel(requestedModel, parentModelName);

  let decision = "allow";
  let reason;

  if (missingModel) {
    decision = enforce ? "deny" : "allow";
    reason = enforce
      ? "Blocked by pre-invoke-subagent hook: explicit Model parameter is required per docs/operations/MODEL_ROUTING.md."
      : "Warning: invoke_subagent called without explicit Model parameter (implicit inherit).";
  } else if (carbonBlocked) {
    decision = enforce ? "deny" : "allow";
    reason = enforce
      ? 'Blocked by pre-invoke-subagent hook: Carbon models are prohibited for subagents (implementers and reviewers) per docs/operations/harness/antigravity.md; use at most Gemini Neon (e.g., "Gemini Neon (High)" or "Gemini Neon (Medium)").'
      : "Warning: subagent requested Carbon (or inherited Carbon from parent); cap subagents at Gemini Neon per docs/operations/harness/antigravity.md.";
  }

  return {
    decision,
    reason,
    meta: {
      conversationId: typeof payload?.conversationId === "string" ? payload.conversationId : "",
      parentModelName,
      toolName: typeof toolCall.name === "string" ? toolCall.name : "",
      subagentType: typeName,
      role,
      requestedModel: requestedModel ?? "omitted",
      mode: enforce ? "enforce" : "warning",
      decision,
    },
  };
}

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
    const { decision, reason, meta } = evaluateSubagentCall(payload, enforce);

    try {
      appendAuditLine({
        timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
        ...meta,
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

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  main();
  process.exit(0);
}
