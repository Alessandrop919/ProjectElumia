# Antigravity Model Mapping (`harness/antigravity.md`)

Antigravity resolution of the tiers defined in [MODEL_ROUTING.md](../MODEL_ROUTING.md), which owns all routing rules. Harness-neutral EGM skills and subagent rules live in [AGENT_TOOLING.md](../AGENT_TOOLING.md).

## Primary Session

Select the model in the Antigravity UI selector:

| Workflow Phase | Antigravity UI Model |
| :--- | :--- |
| **Phases 1–2** | `Gemini 4 Carbon` |
| **Phase 3** | `Gemini 4 Neon (High)` *(or `Gemini 4 Carbon` if architectural choices remain open)* |
| **Phases 4–6** | `Gemini 4 Neon (Medium)` or `Orchestrator` |

## Subagents

| Tier | `invoke_subagent` `Model` | Notes |
| :--- | :--- | :--- |
| Economy | `flash_lite` (`flash` for code edits) | Use for high-volume mechanical lookups, scouting, and verbatim check runs. |
| Standard | `flash` | Default for single-area implementers, rubric-driven Goldfish reviewers, `egm-synthesizer`, `egm-bootstrap-orchestrator`, and `browser` UI tasks. |
| Deep | `pro`, or `inherit` only if the parent conversation already runs a deep-reasoning model (e.g., `Gemini 4 Carbon`) | Never use `inherit` as a shortcut to avoid choosing a tier. |

### Explicit `Model` (Rule 8)

- Every `invoke_subagent` call **must** pass an explicit `Model` parameter according to the Tier -> `Model` table above — never omit `Model` to fall back silently. When the parent already runs at the intended tier, pass `Model: "inherit"` explicitly.
- Any delegation log row whose `Requested model` column is `omitted (inherit)` is a policy violation and **must** be flagged in the handoff report.
- Re-evaluate this rule to add child `Model` propagation if either: (a) a custom subagent is defined with `define_subagent(..., EnableSubagentTools=true)` (flag verified present in Antigravity's `define_subagent` tool declaration on `2026-12-13`), or (b) the runtime ever exposes `invoke_subagent` to plugin subagents (verified on `2026-12-13`: neither `egm-synthesizer` nor `egm-bootstrap-orchestrator` can launch children in this runtime).

## Observed Alias Mapping (verified 2026-12-13, re-verify after harness updates)

| `invoke_subagent` `Model` | Observed `model` in `transcript.jsonl` | Source |
| :--- | :--- | :--- |
| `flash_lite` | `gemini-3.5-flash-lite` | `VERIFIED` |
| `flash` | `gemini-4-hydrogen-tiered-high` | `VERIFIED` |
| `pro` | `gemini-4-hydrogen-tiered-xhigh` | `VERIFIED` |
| `inherit` | model of the parent | `VERIFIED` |

> **Observational note:** This table records values observed in runtime `transcript.jsonl` logs on `2026-12-13`, not a backend guarantee. It is **not** proven whether `flash` and `pro` map to different model weights or to the same underlying model with different reasoning budgets.

## On-Demand Delegation Report Format (`.dev/logs/delegation-report.md`)

`.dev/logs/delegation-report.md` is a local operational report excluded from Git via [`.gitignore`](../../../.gitignore). Keep it separate from `.dev/logs/delegations.md`, which the Claude Code `SubagentStop` hook upserts rows into ([harness/claude-code.md](claude-code.md#model-precedence-and-traceability)) and which `--out` would overwrite. Generate it automatically from Antigravity `transcript.jsonl` files with [`scripts/agent-audit/delegation-report.mjs`](../../../scripts/agent-audit/delegation-report.mjs) (which joins parent transcripts for requested model, subagent type, task ID, task category, requested-vs-observed mismatch detection, optional `--flag-mismatch` signaling, and optional per-model USD pricing from a local Git-ignored JSON file such as `.dev/logs/model-prices.json`):

```markdown
| Timestamp (UTC) | Observed model | Source | Tokens (in/cache/out) | Duration | Conversation ID | Requested model | Subagent | Task ID | Task category | Model mismatch |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
```

The Elephant writes **only** the traceability footer; the subagent delegation log (verified `model`, summed `input_tokens`/`cache_read_tokens`/`output_tokens`, duration, conversation ID, and start timestamp) can be generated on demand from runtime `transcript.jsonl` files using [`scripts/agent-audit/delegation-report.mjs`](../../../scripts/agent-audit/delegation-report.mjs) (e.g., `node scripts/agent-audit/delegation-report.mjs --brain <brain-dir> --since <ISO> --out .dev/logs/delegation-report.md`).

## Delegation Audit Hooks (Proposal — NOT Active)

No `.agents/hooks.json` exists in the repository. Activating the hooks below requires explicit human approval. Both are backed by zero-dependency scripts in [`scripts/agent-audit/`](../../../scripts/agent-audit/); neither touches `.dev/logs/delegations.md`.

Proposed `.agents/hooks.json`. Antigravity runs hook commands with `.agents/` as working directory, hence `../scripts/`:

```json
{
  "delegation-session-report": {
    "enabled": true,
    "Stop": [
      { "type": "command", "command": "node ../scripts/agent-audit/hook-stop-report.mjs", "timeout": 20 }
    ]
  },
  "subagent-model-audit": {
    "enabled": true,
    "PreToolUse": [
      {
        "matcher": "invoke_subagent",
        "hooks": [
          { "type": "command", "command": "node ../scripts/agent-audit/hook-pre-invoke-subagent.mjs", "timeout": 5 }
        ]
      }
    ]
  }
}
```

> **Matcher verification:** `hooks.md` documents that `PreToolUse` matches tool names derived by lowercasing the step type and stripping `CORTEX_STEP_TYPE_`. Before relying on `"matcher": "invoke_subagent"`, verify once with a live test that it fires in the installed build.

To disable either hook: set `"enabled": false` in its entry, remove the entry, or delete `.agents/hooks.json`. Antigravity **fails open** on timeouts, non-zero exits, and invalid JSON; both scripts also catch all errors, emit `{"decision": "allow"}`, and exit `0`.

### `Stop` — `delegation-session-report`

- On `Stop`, [`hook-stop-report.mjs`](../../../scripts/agent-audit/hook-stop-report.mjs) reads the `Stop` payload from `stdin` (`transcriptPath`, `cwd`, ...), derives `<brainDir>` and the session start timestamp from `transcriptPath` (read-only), then runs `delegation-report.mjs --brain <brainDir> --since <sessionStartIso> --flag-mismatch --out .dev/logs/session-delegation-report.md` (Git-ignored).
- The report is overwritten on every `Stop`: it is the latest snapshot of the session, not a history.
- Risks: hooks run synchronously, so a brain directory with hundreds of large transcripts can approach the 20s timeout. If a harness version changes the depth of `transcriptPath`, the script falls back to `ANTIGRAVITY_BRAIN_DIR` / `BRAIN_DIR`; if neither is set it warns on `stderr` and writes nothing.

### `PreToolUse` on `invoke_subagent` — `subagent-model-audit`

- Before every `invoke_subagent`, [`hook-pre-invoke-subagent.mjs`](../../../scripts/agent-audit/hook-pre-invoke-subagent.mjs) appends one metadata-only JSONL line (`timestamp`, `conversationId`, `parentModelName`, `toolName`, `subagentType`, `role`, `requestedModel`, `mode`, `decision`; never `Prompt`) to `.dev/logs/pre-invoke-subagent.jsonl` (Git-ignored). Default mode is warn/log only: always `{"decision": "allow"}`, with a warning `reason` if `Model` was omitted.
- **Opt-in blocking (disabled):** `PreToolUse` supports `{"decision": "deny", "reason": "..."}` on `stdout` with exit `0`. Add `--enforce` to the command to deny `invoke_subagent` calls that omit `Model`. A workflow that relies on omission is then denied unless it passes `Model: "inherit"` explicitly.
- Keep blocking disabled until real delegation data exists and the routing policy in [MODEL_ROUTING.md](../MODEL_ROUTING.md) is finalized.

## EGM Plugin (Antigravity)

- **Installed version:** `0.1.1`, in the global plugin directory `~/.gemini/config/plugins/egm/` (the skills, agents, and `resources/` folders referenced in [AGENT_TOOLING.md](../AGENT_TOOLING.md) live there).
- **Antigravity App / IDEs:** `/egm-*` slash syntax is not verified upstream (`docs/harnesses.md` in the EGM plugin). As an operational convention, instruct the agent to read `~/.gemini/config/plugins/egm/skills/<skill-name>/SKILL.md` in full. A standalone Antigravity IDE without isolated subagent delegation cannot run isolated Goldfish reviews.
- **Antigravity CLI (`agy`):** `/egm:egm-<name>` (e.g., `/egm:egm-draft`).

### Verified EGM Agent Limitations (`2026-12-13`)

- **`egm-synthesizer`** has no `invoke_subagent` tool and cannot spawn child reviewers; the Elephant launches individual reviewers directly with explicit `Model` parameters per [MODEL_ROUTING.md](../MODEL_ROUTING.md).
- **`egm-bootstrap-orchestrator`** lacks `invoke_subagent`, directory-listing, file-discovery, and shell tools (only `read_file`, `search_web`, `send_message`, `schedule`, `generate_image`, `manage_task`). Directory scouting must be performed by the Elephant or delegated to a subagent with discovery tools (e.g., built-in `research`) before passing file context to it.
- **Nesting:** consequently, in Antigravity the Elephant launches reviewers and scouts directly.
