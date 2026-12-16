# Antigravity Model Mapping (`harness/antigravity.md`)

Antigravity resolution of the tiers defined in [MODEL_ROUTING.md](../MODEL_ROUTING.md), which owns all routing rules. Verified Antigravity limitations of the EGM agents live in [AGENT_TOOLING.md](../AGENT_TOOLING.md).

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

## Local Delegation Log Format (`.dev/logs/delegations.md`)

`.dev/logs/delegations.md` is a local operational log excluded from Git via [`.gitignore`](../../../.gitignore). Generate it automatically from Antigravity `transcript.jsonl` files with [`scripts/agent-audit/delegation-report.mjs`](../../../scripts/agent-audit/delegation-report.mjs) (which joins parent transcripts for requested model, subagent type, task ID, task category, requested-vs-observed mismatch detection, optional `--flag-mismatch` signaling, and optional per-model USD pricing from a local Git-ignored JSON file such as `.dev/logs/model-prices.json`):

```markdown
| Timestamp (UTC) | Observed model | Source | Tokens (in/cache/out) | Duration | Conversation ID | Requested model | Subagent | Task ID | Task category | Model mismatch |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
```

The Elephant writes **only** the traceability footer; the subagent delegation log (verified `model`, summed `input_tokens`/`cache_read_tokens`/`output_tokens`, duration, conversation ID, and start timestamp) can be generated on demand from runtime `transcript.jsonl` files using [`scripts/agent-audit/delegation-report.mjs`](../../../scripts/agent-audit/delegation-report.mjs) (e.g., `node scripts/agent-audit/delegation-report.mjs --brain <brain-dir> --since <ISO> --out .dev/logs/delegations.md`).
