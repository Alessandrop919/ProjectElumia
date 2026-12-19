import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { hasLoggedDelegation, runStopReport } from "./hook-stop-report.mjs";

const HOOK = fileURLToPath(new URL("./hook-stop-report.mjs", import.meta.url));

let tmpRoot;

before(() => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "hook-stop-report-"));
});

after(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

function setupCase() {
  const caseDir = fs.mkdtempSync(path.join(tmpRoot, "case-"));
  const convId = "11111111-1111-4111-8111-111111111111";
  const brainDir = path.join(caseDir, "brain");
  const logsDir = path.join(brainDir, convId, ".system_generated", "logs");
  fs.mkdirSync(logsDir, { recursive: true });
  const transcriptPath = path.join(logsDir, "transcript.jsonl");
  fs.writeFileSync(
    transcriptPath,
    `${JSON.stringify({ created_at: "2026-12-19T08:00:00.000Z", type: "user" })}\n`,
    "utf8",
  );
  const auditLogPath = path.join(caseDir, "pre-invoke-subagent.jsonl");
  const outFile = path.join(caseDir, "session-delegation-report.md");
  return { caseDir, convId, brainDir, transcriptPath, auditLogPath, outFile };
}

function runHookSubprocess(payload, env = {}) {
  return spawnSync(process.execPath, [HOOK], {
    input: typeof payload === "string" ? payload : JSON.stringify(payload),
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

describe("hook-stop-report: hasLoggedDelegation", () => {
  it("returns false when audit log does not exist", () => {
    const missing = path.join(tmpRoot, "nonexistent.jsonl");
    assert.equal(hasLoggedDelegation("conv-1", missing), false);
  });

  it("returns false when audit log has only other conversationIds and malformed lines", () => {
    const { auditLogPath, convId } = setupCase();
    fs.writeFileSync(
      auditLogPath,
      [
        "{broken json line",
        JSON.stringify({ conversationId: "other-conv", subagentType: "research" }),
        "",
      ].join("\n"),
      "utf8",
    );
    assert.equal(hasLoggedDelegation(convId, auditLogPath), false);
  });

  it("returns true when audit log contains a matching conversationId", () => {
    const { auditLogPath, convId } = setupCase();
    fs.writeFileSync(
      auditLogPath,
      [
        JSON.stringify({ conversationId: "other-conv" }),
        JSON.stringify({ conversationId: convId, subagentType: "research" }),
      ].join("\n") + "\n",
      "utf8",
    );
    assert.equal(hasLoggedDelegation(convId, auditLogPath), true);
  });
});

describe("hook-stop-report: debounce & subprocess execution", () => {
  it("skips spawning delegation-report.mjs when conversationId has 0 logged delegations", () => {
    const { convId, transcriptPath, auditLogPath, outFile } = setupCase();
    let spawnCalled = false;
    const res = runStopReport(
      { conversationId: convId, transcriptPath },
      {
        auditLogPath,
        outFile,
        execFileSyncFn: () => {
          spawnCalled = true;
        },
      },
    );
    assert.equal(spawnCalled, false);
    assert.equal(res.ran, false);
    assert.equal(res.skippedReason, "no-delegations");
    assert.equal(fs.existsSync(outFile), false);
  });

  it("subprocess fast-exits with valid Stop allow JSON when audit log is missing or has 0 matches", () => {
    const { convId, transcriptPath, auditLogPath, outFile } = setupCase();
    const resMissing = runHookSubprocess(
      { conversationId: convId, transcriptPath },
      { ANTIGRAVITY_AUDIT_LOG: auditLogPath, ANTIGRAVITY_REPORT_OUT: outFile },
    );
    assert.equal(resMissing.status, 0);
    assert.deepEqual(JSON.parse(resMissing.stdout), { decision: "allow" });
    assert.equal(fs.existsSync(outFile), false);

    fs.writeFileSync(
      auditLogPath,
      `${JSON.stringify({ conversationId: "22222222-2222-4222-8222-222222222222" })}\n`,
      "utf8",
    );
    const resZero = runHookSubprocess(
      { conversationId: convId, transcriptPath },
      { ANTIGRAVITY_AUDIT_LOG: auditLogPath, ANTIGRAVITY_REPORT_OUT: outFile },
    );
    assert.equal(resZero.status, 0);
    assert.deepEqual(JSON.parse(resZero.stdout), { decision: "allow" });
    assert.equal(fs.existsSync(outFile), false);
  });

  it("subprocess spawns delegation-report.mjs and writes report when conversationId has a logged delegation", () => {
    const { convId, transcriptPath, auditLogPath, outFile } = setupCase();
    fs.writeFileSync(
      auditLogPath,
      `${JSON.stringify({ conversationId: convId, subagentType: "research", requestedModel: "flash" })}\n`,
      "utf8",
    );
    const res = runHookSubprocess(
      { conversationId: convId, transcriptPath },
      { ANTIGRAVITY_AUDIT_LOG: auditLogPath, ANTIGRAVITY_REPORT_OUT: outFile },
    );
    assert.equal(res.status, 0);
    const parsed = JSON.parse(res.stdout);
    assert.deepEqual(parsed, { decision: "allow" });
    assert.equal(fs.existsSync(outFile), true);
  });

  it("runs delegation-report.mjs when conversationId is omitted from payload", () => {
    const { transcriptPath, auditLogPath, outFile } = setupCase();
    let spawnCalled = false;
    const res = runStopReport(
      { transcriptPath },
      {
        auditLogPath,
        outFile,
        execFileSyncFn: () => {
          spawnCalled = true;
        },
      },
    );
    assert.equal(spawnCalled, true);
    assert.equal(res.ran, true);
  });

  it("fails safe with valid Stop allow JSON and exit 0 on malformed stdin", () => {
    const res = runHookSubprocess("{bad json");
    assert.equal(res.status, 0);
    assert.deepEqual(JSON.parse(res.stdout), { decision: "allow" });
  });
});
