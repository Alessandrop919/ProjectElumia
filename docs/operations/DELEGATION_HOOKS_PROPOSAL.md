# Delegation Audit Hooks Proposal (`DELEGATION_HOOKS_PROPOSAL.md`)

> **Status:** Proposal only — **NOT active**. No `.agents/hooks.json` file is present in the repository. Activating hooks requires explicit human approval and placing the configuration in `.agents/hooks.json`.

## Purpose

This proposal defines two Antigravity lifecycle hooks backed by zero-dependency scripts in [`scripts/agent-audit/`](../../scripts/agent-audit/):

1. **`Stop` (`delegation-session-report`)** — runs [`scripts/agent-audit/delegation-report.mjs`](../../scripts/agent-audit/delegation-report.mjs) scoped to the current session (`--since` = session start timestamp) via [`scripts/agent-audit/hook-stop-report.mjs`](../../scripts/agent-audit/hook-stop-report.mjs) and writes the Markdown output to `.dev/logs/session-delegation-report.md` (Git-ignored via [`.gitignore`](../../.gitignore)), without touching `.dev/logs/delegations.md`.
2. **`PreToolUse` (`subagent-model-audit`)** — observes `invoke_subagent` calls via [`scripts/agent-audit/hook-pre-invoke-subagent.mjs`](../../scripts/agent-audit/hook-pre-invoke-subagent.mjs) in **warning/log mode only** by default (`decision: "allow"`), appending metadata-only JSONL records to `.dev/logs/pre-invoke-subagent.jsonl` (Git-ignored). Blocking mode (`--enforce`) is documented below as an opt-in option and left **disabled** by default.

## Proposed `.agents/hooks.json` Content

> **Working directory note:** Per Antigravity's `hooks.json` specification, hook commands execute with the directory containing `hooks.json` (`.agents/`) as their working directory. Commands below therefore invoke `../scripts/agent-audit/...`.

```json
{
  "delegation-session-report": {
    "enabled": true,
    "Stop": [
      {
        "type": "command",
        "command": "node ../scripts/agent-audit/hook-stop-report.mjs",
        "timeout": 20
      }
    ]
  },
  "subagent-model-audit": {
    "enabled": true,
    "PreToolUse": [
      {
        "matcher": "invoke_subagent",
        "hooks": [
          {
            "type": "command",
            "command": "node ../scripts/agent-audit/hook-pre-invoke-subagent.mjs",
            "timeout": 5
          }
        ]
      }
    ]
  }
}
```

> **Matcher verification note:** Antigravity's `hooks.md` documents that `PreToolUse` matches tool names derived by lowercasing the step type and stripping `CORTEX_STEP_TYPE_`. Before relying on `"matcher": "invoke_subagent"` in production, verify once with a live test that `invoke_subagent` fires the hook in the installed Antigravity build.

---

## Hook 1: `Stop` (`delegation-session-report`)

- **What it does:**
  - Triggered when the agent execution loop terminates (`Stop` event).
  - Receives the `Stop` JSON payload on `stdin` (`conversationId`, `transcriptPath`, `terminationReason`, `continuationActive`, `fullyIdle`, `cwd`, etc.).
  - [`hook-stop-report.mjs`](../../scripts/agent-audit/hook-stop-report.mjs) derives `<brainDir>` and the earliest `created_at` ISO timestamp from `transcriptPath` (strictly read-only), then executes `delegation-report.mjs --brain <brainDir> --since <sessionStartIso> --flag-mismatch --out .dev/logs/session-delegation-report.md`.
  - Emits `{"decision": "allow"}` on `stdout` so the agent stops normally without triggering a continuation loop.
  - Never modifies `.dev/logs/delegations.md`.
- **What can go wrong:**
  - **Synchronous blocking & timeout:** Antigravity runs hooks synchronously on the agent loop. If the brain directory contains hundreds of large transcripts, scanning can approach the 20s hook timeout (default 30s). If it times out or crashes, Antigravity logs the error and **fails open** (allowing the session to stop), and `hook-stop-report.mjs` also catches all errors internally and exits `0` with `{"decision": "allow"}`.
  - **Missing or moved `transcriptPath`:** If a harness version changes the directory depth of `transcriptPath`, `deriveBrainDir` falls back to `ANTIGRAVITY_BRAIN_DIR` / `BRAIN_DIR`; if neither is available, it logs a warning to `stderr` and exits `0` without writing a report.
  - **Overwriting per-turn output:** `.dev/logs/session-delegation-report.md` is overwritten on each `Stop` event; it represents the latest snapshot of the current session rather than an append-only history.
- **How to disable it:**
  - Set `"enabled": false` inside `"delegation-session-report"` in `.agents/hooks.json`, or remove the `"delegation-session-report"` entry, or delete `.agents/hooks.json`.

---

## Hook 2: `PreToolUse` on `invoke_subagent` (`subagent-model-audit`)

- **What it does (default warning/log mode):**
  - Triggered before every `invoke_subagent` tool step.
  - Receives `toolCall` (`id`, `name`, `args`), `stepIdx`, and common metadata (`conversationId`, `modelName`, `cwd`, etc.) on `stdin`.
  - [`hook-pre-invoke-subagent.mjs`](../../scripts/agent-audit/hook-pre-invoke-subagent.mjs) appends a metadata-only JSONL line (`timestamp`, `conversationId`, `parentModelName`, `toolName`, `subagentType`, `role`, `requestedModel`, `mode`, `decision` — never `Prompt`) to `.dev/logs/pre-invoke-subagent.jsonl`.
  - Always emits `{"decision": "allow"}` (with a warning `reason` if `Model` was omitted) and **always exits with code `0`**.
- **Optional blocking mode (disabled by default):**
  - Antigravity's `hooks.md` confirms that `PreToolUse` supports hard blocking by exiting `0` and emitting `{"decision": "deny", "reason": "..."}` on `stdout`.
  - To enable blocking when `Model` is omitted on `invoke_subagent`, change the command in `.agents/hooks.json` to pass `--enforce`:
    ```json
    "command": "node ../scripts/agent-audit/hook-pre-invoke-subagent.mjs --enforce"
    ```
  - **Recommendation:** Keep blocking disabled until real delegation data has been collected and the routing policy in [AGENT_TOOLING.md](AGENT_TOOLING.md) is finalized.
- **What can go wrong:**
  - **Synchronous latency:** Runs before every `invoke_subagent` call; a 5s timeout caps worst-case delay.
  - **False blocks in `--enforce` mode:** If a valid workflow intentionally omits `Model` (e.g., relying on `inherit` when the parent is already at the target tier), `--enforce` would deny the call unless `Model: "inherit"` is passed explicitly.
  - **Script/I/O errors:** In user/workspace `hooks.json`, Antigravity logs non-zero exit codes, timeouts, or invalid JSON and **fails open**. In addition, `hook-pre-invoke-subagent.mjs` wraps all I/O and parsing in `try/catch`, emits `{"decision": "allow"}`, and exits `0` so it cannot crash or stall a session.
- **How to disable it:**
  - Set `"enabled": false` inside `"subagent-model-audit"` in `.agents/hooks.json`, or remove the `"subagent-model-audit"` entry, or delete `.agents/hooks.json`.
