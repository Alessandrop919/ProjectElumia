import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), "hook-subagent-stop-log.mjs");
const SECRET = "sk-test-SECRET-do-not-log-123";

let tmp;

before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "subagent-stop-log-"));
});

after(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function newProject() {
  return fs.mkdtempSync(path.join(tmp, "proj-"));
}

function writeTranscript(dir, name = "agent-abc123.jsonl") {
  const sessionDir = path.join(dir, "sess-1", "subagents");
  fs.mkdirSync(sessionDir, { recursive: true });
  const file = path.join(sessionDir, name);
  const lines = [
    { type: "user", timestamp: "2026-12-18T10:00:00.000Z", agentId: "abc123", message: { role: "user", content: `prompt ${SECRET}` } },
    {
      type: "assistant",
      timestamp: "2026-12-18T10:00:05.000Z",
      message: {
        id: "msg_1",
        model: "claude-test-model",
        content: [{ type: "text", text: `reply ${SECRET}` }],
        usage: { input_tokens: 10, cache_read_input_tokens: 100, output_tokens: 5 },
      },
    },
    {
      type: "assistant",
      timestamp: "2026-12-18T10:01:05.000Z",
      message: {
        id: "msg_2",
        model: "claude-test-model",
        content: [{ type: "text", text: "done" }],
        usage: { input_tokens: 20, cache_read_input_tokens: 200, output_tokens: 7 },
      },
    },
  ];
  fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  return file;
}

function runHook(stdin, projectDir) {
  return spawnSync(process.execPath, [HOOK], {
    input: stdin,
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir },
  });
}

function readLog(projectDir) {
  return fs.readFileSync(path.join(projectDir, ".dev", "logs", "delegations.md"), "utf8");
}

function payload(extra) {
  return JSON.stringify({
    session_id: "sess-1",
    hook_event_name: "SubagentStop",
    agent_id: "abc123",
    agent_type: "Explore",
    last_assistant_message: `final ${SECRET}`,
    ...extra,
  });
}

describe("hook-subagent-stop-log", () => {
  it("writes a VERIFIED row with observed model and summed tokens", () => {
    const proj = newProject();
    const transcript = writeTranscript(proj);
    const res = runHook(payload({ agent_transcript_path: transcript }), proj);
    assert.equal(res.status, 0);
    assert.equal(res.stdout, "");
    const log = readLog(proj);
    assert.match(log, /^\| Timestamp \(UTC\) \|/m);
    const row = log.split("\n").find((l) => l.includes("claude-test-model"));
    assert.ok(row, "row with observed model");
    assert.match(row, /`VERIFIED`/);
    assert.match(row, /`30\/300\/12`/);
    assert.match(row, /`1m 5s`/);
    assert.match(row, /`Explore`/);
    assert.match(row, /`abc123`/);
  });

  it("upserts one row per agent_id with the latest totals and one header", () => {
    const proj = newProject();
    const transcript = writeTranscript(proj);
    runHook(payload({ agent_transcript_path: transcript }), proj);
    fs.appendFileSync(
      transcript,
      JSON.stringify({
        type: "assistant",
        timestamp: "2026-12-18T10:02:05.000Z",
        message: { id: "msg_3", model: "claude-test-model", usage: { input_tokens: 1, cache_read_input_tokens: 1, output_tokens: 1 } },
      }) + "\n",
    );
    runHook(payload({ agent_transcript_path: transcript }), proj);
    runHook(payload({ agent_transcript_path: transcript, agent_id: "other" }), proj);
    const log = readLog(proj);
    assert.equal(log.match(/^\| Timestamp \(UTC\)/gm).length, 1);
    const rows = log.split("\n").filter((l) => l.includes("claude-test-model"));
    assert.equal(rows.length, 2);
    assert.equal(rows.filter((r) => r.endsWith("`abc123` |")).length, 1);
    assert.match(rows.find((r) => r.endsWith("`abc123` |")), /`31\/301\/13`/);
  });

  it("uses the first user entry as start, ignoring inherited earlier timestamps", () => {
    const proj = newProject();
    const transcript = writeTranscript(proj);
    const body = fs.readFileSync(transcript, "utf8");
    fs.writeFileSync(
      transcript,
      JSON.stringify({ type: "attachment", timestamp: "2026-12-18T09:00:00.000Z" }) + "\n" + body,
    );
    runHook(payload({ agent_transcript_path: transcript }), proj);
    const row = readLog(proj).split("\n").find((l) => l.includes("claude-test-model"));
    assert.match(row, /`2026-12-18T10:00:00.000Z`/);
    assert.match(row, /`1m 5s`/);
  });

  it("reports unknown/UNAVAILABLE for a missing transcript", () => {
    const proj = newProject();
    const res = runHook(payload({ agent_transcript_path: path.join(proj, "nope.jsonl") }), proj);
    assert.equal(res.status, 0);
    assert.equal(res.stdout, "");
    const row = readLog(proj).split("\n").find((l) => l.includes("`abc123`"));
    assert.match(row, /`unknown`/);
    assert.match(row, /`UNAVAILABLE`/);
    assert.doesNotMatch(row, /VERIFIED/);
  });

  it("reports UNAVAILABLE when the transcript path is absent", () => {
    const proj = newProject();
    const res = runHook(payload({}), proj);
    assert.equal(res.status, 0);
    assert.match(readLog(proj), /`UNAVAILABLE`/);
  });

  it("recovers agent type and requested model from meta.json when the transcript is not flushed yet", () => {
    const proj = newProject();
    const transcript = writeTranscript(proj);
    fs.writeFileSync(transcript, "");
    fs.writeFileSync(
      transcript.replace(/\.jsonl$/, ".meta.json"),
      JSON.stringify({ agentType: "independent-reviewer", model: "sonnet" }),
    );
    const res = runHook(payload({ agent_transcript_path: transcript, agent_type: undefined }), proj);
    assert.equal(res.status, 0);
    const row = readLog(proj).split("\n").find((l) => l.includes("`abc123`"));
    assert.match(row, /`independent-reviewer`/);
    assert.match(row, /`sonnet`/);
    assert.match(row, /`UNAVAILABLE`/);
  });

  it("derives the transcript from the main transcript_path when agent_transcript_path is absent", () => {
    const proj = newProject();
    writeTranscript(proj);
    const mainTranscript = path.join(proj, "sess-1.jsonl");
    const res = runHook(payload({ transcript_path: mainTranscript, agent_type: undefined }), proj);
    assert.equal(res.status, 0);
    const row = readLog(proj).split("\n").find((l) => l.includes("`abc123`"));
    assert.match(row, /`VERIFIED`/);
    assert.match(row, /`claude-test-model`/);
  });

  it("writes no row without an agent type, transcript or meta file", () => {
    const proj = newProject();
    for (const extra of [{}, { agent_transcript_path: path.join(proj, "nope.jsonl") }]) {
      const res = runHook(payload({ agent_type: undefined, ...extra }), proj);
      assert.equal(res.status, 0);
      assert.equal(res.stdout, "");
    }
    assert.ok(!fs.existsSync(path.join(proj, ".dev", "logs", "delegations.md")));
  });

  it("logs an untyped event that has only a meta file", () => {
    const proj = newProject();
    const transcript = path.join(proj, "agent-abc123.jsonl");
    fs.writeFileSync(path.join(proj, "agent-abc123.meta.json"), JSON.stringify({ model: "sonnet" }));
    runHook(payload({ agent_type: undefined, agent_transcript_path: transcript }), proj);
    const row = readLog(proj).split("\n").find((l) => l.includes("`abc123`"));
    assert.equal(row.split(" | ")[3], "`unknown`");
    assert.match(row, /`sonnet`/);
  });

  for (const [label, meta, expected] of [
    ["the first TASK match", { description: `Implement TASK-0135 then TASK-0136 ${SECRET}` }, "`TASK-0135`"],
    ["nothing without a match", { description: `TASK-12 TASK-01356 ${SECRET}` }, ""],
    ["nothing without a meta file", null, ""],
  ]) {
    it(`fills Task ID with ${label} and leaks no description text`, () => {
      const proj = newProject();
      const transcript = writeTranscript(proj);
      if (meta) fs.writeFileSync(transcript.replace(/\.jsonl$/, ".meta.json"), JSON.stringify(meta));
      runHook(payload({ agent_transcript_path: transcript }), proj);
      const log = readLog(proj);
      const row = log.split("\n").find((l) => l.includes("claude-test-model"));
      assert.equal(row.split(" | ")[1], expected);
      assert.ok(!log.includes(SECRET));
      assert.ok(!log.includes("Implement"));
    });
  }

  it("never writes message content or last_assistant_message", () => {
    const proj = newProject();
    const transcript = writeTranscript(proj);
    runHook(payload({ agent_transcript_path: transcript }), proj);
    assert.ok(!readLog(proj).includes(SECRET));
    assert.ok(!readLog(proj).includes("reply"));
  });

  it("sanitises agent_type so it cannot inject table content", () => {
    const proj = newProject();
    const transcript = writeTranscript(proj);
    runHook(payload({ agent_transcript_path: transcript, agent_type: "x | evil\n| injected |`" }), proj);
    const log = readLog(proj);
    assert.ok(!log.includes("evil\n"));
    const rows = log.split("\n").filter((l) => l.includes("claude-test-model"));
    assert.equal(rows.length, 1);
    // 10 columns -> 11 pipe characters, none introduced by the agent type.
    assert.equal(rows[0].split("|").length - 1, 11);
  });

  it("exits 0 with no stdout on malformed stdin", () => {
    const proj = newProject();
    for (const input of ["{not json", "", "[]", "null"]) {
      const res = runHook(input, proj);
      assert.equal(res.status, 0);
      assert.equal(res.stdout, "");
    }
  });

  it("falls back to cwd from the payload when CLAUDE_PROJECT_DIR is unset", () => {
    const proj = newProject();
    const transcript = writeTranscript(proj);
    const env = { ...process.env };
    delete env.CLAUDE_PROJECT_DIR;
    const res = spawnSync(process.execPath, [HOOK], {
      input: payload({ agent_transcript_path: transcript, cwd: proj }),
      encoding: "utf8",
      env,
    });
    assert.equal(res.status, 0);
    assert.match(readLog(proj), /claude-test-model/);
  });
});
