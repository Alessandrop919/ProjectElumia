# Antigravity Model Mapping (`harness/antigravity.md`)

Antigravity resolution of the tiers defined in [MODEL_ROUTING.md](../MODEL_ROUTING.md), which owns all routing rules. Harness-neutral EGM skills and subagent rules live in [AGENT_TOOLING.md](../AGENT_TOOLING.md).

## Primary Session

Select the model in the Antigravity UI selector:

| Workflow Phase | Antigravity UI Model |
| :--- | :--- |
| **Phases 1–2** | `Gemini Carbon (Medium)` or `Gemini Carbon (High)` *(or `Orchestrator (Carbon)`)* |
| **Phase 3** | `Gemini Neon (High)` *(or `Gemini Carbon (Medium)` / `(High)` if architectural choices remain open)* |
| **Phases 4–6** | `Gemini Neon (Medium)` or `Orchestrator (Neon)` |

## Subagents

| Tier | `invoke_subagent` `Model` | Notes |
| :--- | :--- | :--- |
| Economy | `flash_lite` (`flash` for code edits) | Use for high-volume mechanical lookups, scouting, and verbatim check runs. |
| Standard | `flash` | Default for single-area implementers, rubric-driven Goldfish reviewers, `egm-synthesizer`, `egm-bootstrap-orchestrator`, and `browser` UI tasks (explicit UI-named selections such as `Gemini Neon (Medium)` or `Gemini Helium (High)` are also accepted). |
| Deep | `Gemini Neon (High)` (`inherit` only when the parent already runs `Gemini Neon (High)`) | Cap all subagents (implementers and reviewers) at `Neon` — **never** use `Carbon` in `invoke_subagent`. Do **not** assume `pro` maps to `Deep` (`pro` resolves to `Hydrogen (XHigh)`). Never use `inherit` as a shortcut to avoid choosing a tier. |

### Subagent Model Cap (Max Neon)

All subagent delegations — both **implementers** (`Area Implementer`, including `Mandatory Deep` tasks) and **reviewers** (`Independent Reviewer` and all EGM Goldfish reviewers: `egm-design`, `egm-zoom-out`, `egm-implementation-readiness`, `egm-inventive-catalyst`, `egm-structural`, `egm-style`, `egm-comprehension`, `egm-codebase-details`) — must **never** run on `Carbon` (`Gemini Carbon (...)` or `Orchestrator (Carbon)`) to control token consumption:

- **Cap:** select at most `Neon` (`Gemini Neon (High)` for `Deep` / `Mandatory Deep` / escalated tasks and reviews; `Gemini Neon (Medium)` or `flash` for `Standard` tasks and reviews).
- **No Carbon inheritance:** when the primary session runs on `Carbon` (e.g., Phases 1–2), never pass `Model: "inherit"` to any subagent; pass an explicit `Neon`, `Standard`, or `Economy` model instead.

### Mandatory Deep Routing

When a task or review requires `Deep` under `Mandatory Deep` (see the read-only endpoint exception in [MODEL_ROUTING.md](../MODEL_ROUTING.md#tier-criteria)), pass `Model: "Gemini Neon (High)"` explicitly (never `Carbon`). If `Gemini Neon (High)` is unavailable or quota-blocked in `invoke_subagent`, stop and report to the user (Rule 4) rather than falling back silently to `pro` (`Hydrogen (XHigh)`) or `Carbon`.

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

> **Observational note:** This table records alias values observed in runtime `transcript.jsonl` logs on `2026-12-13`, not a backend guarantee. In particular, `pro` resolves to `gemini-4-hydrogen-tiered-xhigh` (`Hydrogen (XHigh)`), **not** `Carbon`; explicit UI-named choices (`Gemini Carbon (Medium)`, `Gemini Neon (High)`, etc.) are directly selectable in `invoke_subagent`'s `Model` parameter.

## Antigravity Subagent Roles & Context Budget

- **Subagent types and read-only reviewer protocol:**
  - **`research`** runs in a read-only sandbox with no shell or network access — use it at `flash_lite` (`Economy`) for file/symbol lookups and spec reading. Because `research` has no shell tool, it **cannot** run `git diff`, `git show`, `git status`, `git log`, or test suites.
  - **`self`** inherits the parent toolset (`read_file`, `write_file`, `edit_file`, `run_command`) in a fresh conversation with zero parent history:
    - **`Area Implementer`:** invoke `self` (protected by `workspace-safety-guard` in `.agents/hooks.json`).
    - **`Independent Reviewer`:** invoke `self` (so the reviewer can inspect the diff itself via read-only Git). **Strict read-only protocol:** Antigravity has no separate read-only reviewer subagent type, so the orchestrator prompt must instruct the `self` reviewer **never** to create, edit, or delete files (`write_file`, `edit_file`, or mutating shell commands), **never** to run Git mutations, and to inspect the diff itself using read-only Git (`git status`, `git diff`, `git show`, `git log`) plus `read_file` on target files and area `AGENTS.md`. Round 2+ continues the same reviewer via `send_message` with only the fix delta and `Decisions already made`.
  - **`browser`:** built-in webview browser subagent (`Model: "flash"` default unless the user specifies another model).
- **Context budget:** size thresholds ([DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) item `11`), delegation limits, session caps (1 User Story, 4 tasks, or 2 waves), proactive isolation triggers, and the 15-line handoff micro-template are defined in [MODEL_ROUTING.md](../MODEL_ROUTING.md#task-size-and-context-budget). Because Antigravity does not expose a live context-window `%` counter per turn, enforce the 1 User Story / 4 tasks / 2 waves cap conservatively and hand off to a fresh session earlier whenever exploratory output or multi-round diffs grow heavy.

## On-Demand Delegation Report Format (`.dev/logs/delegation-report.md`)

`.dev/logs/delegation-report.md` is a local operational report excluded from Git via [`.gitignore`](../../../.gitignore). Keep it separate from `.dev/logs/delegations.md`, which the Claude Code `SubagentStop` hook upserts rows into ([harness/claude-code.md](claude-code.md#model-precedence-and-traceability)) and which `--out` would overwrite. Generate it automatically from Antigravity `transcript.jsonl` files with [`scripts/agent-audit/delegation-report.mjs`](../../../scripts/agent-audit/delegation-report.mjs) (which joins parent transcripts for requested model, subagent type, task ID, task category, requested-vs-observed mismatch detection, optional `--flag-mismatch` signaling, and optional per-model USD pricing from a local Git-ignored JSON file such as `.dev/logs/model-prices.json`, inserting `Est. Cost (USD)` after `Conversation ID` when enabled):

```markdown
| Timestamp (UTC) | Observed model | Source | Tokens (in/cache/out) | Duration | Conversation ID | Requested model | Subagent | Task ID | Task category | Model mismatch | Harness |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
```

The Elephant writes **only** the traceability footer; the subagent delegation log (verified `model`, summed `input_tokens`/`cache_read_tokens`/`output_tokens`, duration, conversation ID, and start timestamp) can be generated on demand from runtime `transcript.jsonl` files using [`scripts/agent-audit/delegation-report.mjs`](../../../scripts/agent-audit/delegation-report.mjs) (e.g., `node scripts/agent-audit/delegation-report.mjs --brain <brain-dir> --since <ISO> --out .dev/logs/delegation-report.md`).

## Delegation Audit Hooks

Active workspace hooks are configured in [`.agents/hooks.json`](../../../.agents/hooks.json) and backed by zero-dependency scripts in [`scripts/agent-audit/`](../../../scripts/agent-audit/) (Antigravity runs hook commands with `.agents/` as working directory, hence `../scripts/agent-audit/...`). To disable any hook, set `"enabled": false` or remove its entry in `.agents/hooks.json`.

- **`PreToolUse` (`invoke_subagent`, timeout `5`s) — `subagent-model-audit`:** [`hook-pre-invoke-subagent.mjs`](../../../scripts/agent-audit/hook-pre-invoke-subagent.mjs) runs with `--enforce`. It appends a metadata-only JSONL entry (`timestamp`, `conversationId`, `parentModelName`, `toolName`, `subagentType`, `role`, `requestedModel`, `mode`, `decision`; never `Prompt`) to `.dev/logs/pre-invoke-subagent.jsonl` (Git-ignored) and **denies** (`{"decision": "deny"}`) any `invoke_subagent` call that omits `Model` / passes a blank string (enforcing [MODEL_ROUTING.md](../MODEL_ROUTING.md) Rule 8) or requests a `Carbon` model (or `inherit` when the parent session runs on `Carbon`), enforcing the Subagent Model Cap (Max Neon) for both implementers and reviewers (still fails open on unexpected script errors).
- **`PreToolUse` (`read_file|write_file|edit_file|run_command`, timeout `5`s) — `workspace-safety-guard`:** [`hook-antigravity-guard.mjs`](../../../scripts/agent-audit/hook-antigravity-guard.mjs) enforces deterministic file and command guardrails: `"deny"` on `.env`/`.env.*` (except `.env.example`), `supabase/signing_keys.json`, `supabase/.temp/**`, `CLAUDE.md`/`CLAUDE.local.md`/`.claude/CLAUDE.md`, `git push --force`/`-f`/`+ref`, `--no-verify`/`commit -n`/`core.hooksPath=`, and `npx expo-doctor`/`eas-cli` without `--no-install`; `"force_ask"` on `write_file`/`edit_file` under `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, and `docs/architecture/**`, as well as `git reset --hard`, `git rebase`, `git merge`, `git branch -d/-D`, and `gh pr merge`. Emits strict protojson `{"decision", "reason"?}` and always exits `0`.
- **`Stop` (timeout `20`s) — `delegation-session-report`:** [`hook-stop-report.mjs`](../../../scripts/agent-audit/hook-stop-report.mjs) is debounced via `hasLoggedDelegation(conversationId)` against `.dev/logs/pre-invoke-subagent.jsonl` (skipping with `no-delegations` when the conversation made no logged `invoke_subagent` calls). When delegations occurred, it derives `<brainDir>` and the session start timestamp from `transcriptPath` (falling back to `ANTIGRAVITY_BRAIN_DIR` / `BRAIN_DIR`) and runs `delegation-report.mjs --brain <brainDir> --since <sessionStartIso> --flag-mismatch --out .dev/logs/session-delegation-report.md` (Git-ignored per-session snapshot, separate from `.dev/logs/delegations.md`), always exiting `0` with `{"decision": "allow"}`.

## EGM Plugin (Antigravity)

- **Installed version:** `0.1.1` in the global plugin directory `~/.gemini/config/plugins/egm/` (the skills, agents, and `resources/` folders referenced in [EGM_REFERENCE.md](../EGM_REFERENCE.md) live there). **Parity target:** `0.2.0` (matching Claude Code, which adds the `/egm` entry-point skill absent in `0.1.1`).
- **Antigravity App / IDEs:** `/egm-*` slash syntax is not verified upstream (`docs/harnesses.md` in the EGM plugin). As an operational convention, instruct the agent to read `~/.gemini/config/plugins/egm/skills/<skill-name>/SKILL.md` in full. A standalone Antigravity IDE without isolated subagent delegation cannot run isolated Goldfish reviews.
- **Antigravity CLI (`agy`):** `/egm:egm-<name>` (e.g., `/egm:egm-draft`).

### Verified EGM Agent Limitations (`2026-12-13`)

- **`egm-synthesizer`** has no `invoke_subagent` tool and cannot spawn child reviewers; the Elephant launches individual reviewers directly with explicit `Model` parameters per [MODEL_ROUTING.md](../MODEL_ROUTING.md).
- **`egm-bootstrap-orchestrator`** lacks `invoke_subagent`, directory-listing, file-discovery, and shell tools (only `read_file`, `search_web`, `send_message`, `schedule`, `generate_image`, `manage_task`). Directory scouting must be performed by the Elephant or delegated to a subagent with discovery tools (e.g., built-in `research`) before passing file context to it.
- **Nesting:** consequently, in Antigravity the Elephant launches reviewers and scouts directly.
