# Model Selection & Delegation Routing (`MODEL_ROUTING.md`)

Operational model-tiering, harness mapping, and delegation traceability policy for `ProjectElumia`. Harness-wide EGM tooling and portability rules live in [AGENT_TOOLING.md](AGENT_TOOLING.md); provider-neutral workflow phases live in [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md).

## Decision Rules

1. **Declare the choice:** state the selected tier and resolved model in every subagent handoff and in the final task report.
2. **Escalation:** escalate one tier only for capability failures (incorrect output, failing independent review twice, or inability to complete a well-specified task). For document reviews, if a `Standard` Goldfish returns **zero findings on the first pass** of a non-trivial design document, treat that as a false-negative signal and re-run on `Deep` (this does not apply to subsequent passes after findings have been resolved). Blockers caused by missing requirements, permissions, or conflicting documents are never escalated: report them per [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md). If a `Deep` subagent fails, stop and ask the user.
3. **Reviewer floor:** an independent reviewer of a change must run at a tier at least equal to the implementer's tier.
4. **No silent fallback:** on quota or availability errors, report to the user instead of switching models autonomously.
5. **Precedence:** explicit user instruction > skill- or harness-mandated model > this document.
6. **Portability:** concrete model identifiers live only in the mapping tables below; never in `AGENTS.md`, `docs/delivery/*`, or `docs/templates/*`. Abstract tier names may be referenced elsewhere.
7. **Delegation traceability:**
   - The Elephant's final output **must** end with the traceability footer:
     `[agent=<name> | model=<id> | source=<VERIFIED|DECLARED|SELF-REPORTED|UNAVAILABLE> | task=<id>]`
     where `VERIFIED` = observed in runtime `transcript.jsonl`, `DECLARED` = declared from explicit harness/UI selection when no transcript exists, `SELF-REPORTED` = unverified self-claim (never authoritative), and `UNAVAILABLE` = transcript missing or unreadable.
   - Subagents have no access to their own verified model ID and **must not** guess it. They emit `model=unknown | source=UNAVAILABLE`, or omit the footer when the Elephant writes it.
   - The Elephant writes **only** the traceability footer; the subagent delegation log (verified `model`, summed `input_tokens`/`cache_read_tokens`/`output_tokens`, duration, conversation ID, and start timestamp) can be generated on demand from runtime `transcript.jsonl` files using [`scripts/agent-audit/delegation-report.mjs`](../../scripts/agent-audit/delegation-report.mjs) (e.g., `node scripts/agent-audit/delegation-report.mjs --brain <brain-dir> --since <ISO> --out .dev/logs/delegations.md`).
   - If a transcript is missing or unreadable, report `model=unknown | source=UNAVAILABLE`. Never fill the field from memory, from the tier table, or from the subagent's self-report.
8. **Explicit `Model` on every delegation:**
   - Every `invoke_subagent` call **must** pass an explicit `Model` parameter according to the Tier -> `Model` table below — never omit `Model` to fall back silently. When the parent already runs at the intended tier, pass `Model: "inherit"` explicitly.
   - Any delegation log row whose `Requested model` column is `omitted (inherit)` is a policy violation and **must** be flagged in the handoff report.
   - Re-evaluate this rule to add child `Model` propagation if either: (a) a custom subagent is defined with `define_subagent(..., EnableSubagentTools=true)` (flag verified present in Antigravity's `define_subagent` tool declaration on `2026-12-13`), or (b) the runtime ever exposes `invoke_subagent` to plugin subagents (verified on `2026-12-13`: neither `egm-synthesizer` nor `egm-bootstrap-orchestrator` can launch children in this runtime).

## Primary Session (Elephant) Model Selection

The Elephant (parent conversation) should not stay pinned to the heaviest model across every phase. Match the primary session's capability tier to the current workflow phase in [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md), then resolve it via the Antigravity UI selector:

| Workflow Phase | Abstract Tier | Antigravity UI Model | Rationale |
| :--- | :--- | :--- | :--- |
| **Phases 1–2 — Ideation, Design & ADR** (`egm-brainstorm`, `egm-draft`, threat modeling, cross-stack blockers) | **Deep** | `Gemini 4 Carbon` | Open-ended architectural trade-offs and prevention of expensive downstream flaws. |
| **Phase 3 — Planning & Complex Resolution** (`github-task-planner`, complex `egm-resolve`) | **Standard–High** *(or **Deep** if architectural choices remain open)* | `Gemini 4 Neon (High)` *(or `Gemini 4 Carbon`)* | Balances structural consistency with speed when decomposing approved designs into atomic tasks. |
| **Phases 4–6 — Scoped Execution & Orchestration** (`github-task-runner`, `egm-lite`, implementation waves, lint/test loops) | **Standard** | `Gemini 4 Neon (Medium)` or `Orchestrator` | Specifications are frozen: maximizes per-turn efficiency, lowers latency, and preserves Deep quota for critical Goldfish reviews and Mandatory Deep scopes. |

## Subagent Model Selection

Subagents must not implicitly inherit the parent conversation's model. For each subagent, the orchestrating agent selects an abstract capability tier using the criteria below, then resolves it through the harness mapping table.

### Tier Criteria

| Tier | Use for | Typical roles |
| :--- | :--- | :--- |
| **Economy** | Mechanical, low-ambiguity work: a single file, a narrow `File Scope`, small code/config/doc edits, no new logic branches. | Small-task implementers (single-file mechanical edits); `research` lookups and directory scouting; running checks/linters and reporting results verbatim. |
| **Standard** | Multi-file changes or non-trivial logic within a single area; rubric-driven reviews; synthesis and browser UI flows. | `Area Implementer` (single-area multi-file tasks); `Independent Reviewer` (for Standard-tier changes, per Reviewer floor); `egm-structural`, `egm-style`, `egm-comprehension`, `egm-codebase-details`, `egm-synthesizer`, `egm-bootstrap-orchestrator`; `browser` UI tasks. |
| **Deep** | Open-ended reasoning, trade-offs, cross-area design, or anything security-sensitive. | `egm-design`, `egm-zoom-out`, `egm-implementation-readiness`, `egm-inventive-catalyst`; `Independent Reviewer` for Deep / Mandatory Deep changes; ADR/design authoring; threat modeling. |

**Mandatory Deep (regardless of size):** changes to `supabase/` migrations (especially irreversible data migrations), RLS policies, RBAC/permissions, Auth/Storage configuration, secrets handling, CI/CD workflows with secrets (`.github/workflows/`), API trust boundaries, or dependency manifests and lockfiles.

When in doubt between two tiers, pick the lower one and rely on escalation (Rule 2), except for Mandatory Deep scopes.

### Harness Mapping (Antigravity)

| Tier | `invoke_subagent` `Model` | Notes |
| :--- | :--- | :--- |
| Economy | `flash_lite` (`flash` for code edits) | Use for high-volume mechanical lookups, scouting, and verbatim check runs. |
| Standard | `flash` | Default for single-area implementers, rubric-driven Goldfish reviewers, `egm-synthesizer`, `egm-bootstrap-orchestrator`, and `browser` UI tasks. |
| Deep | `pro`, or `inherit` only if the parent conversation already runs a deep-reasoning model (e.g., `Gemini 4 Carbon`) | Never use `inherit` as a shortcut to avoid choosing a tier. |

#### Observed Alias Mapping (verified 2026-12-13, re-verify after harness updates)

| `invoke_subagent` `Model` | Observed `model` in `transcript.jsonl` | Source |
| :--- | :--- | :--- |
| `flash_lite` | `gemini-3.5-flash-lite` | `VERIFIED` |
| `flash` | `gemini-4-hydrogen-tiered-high` | `VERIFIED` |
| `pro` | `gemini-4-hydrogen-tiered-xhigh` | `VERIFIED` |
| `inherit` | model of the parent | `VERIFIED` |

> **Observational note:** This table records values observed in runtime `transcript.jsonl` logs on `2026-12-13`, not a backend guarantee. It is **not** proven whether `flash` and `pro` map to different model weights or to the same underlying model with different reasoning budgets.

## Local Delegation Log Format (`.dev/logs/delegations.md`)

`.dev/logs/delegations.md` is a local operational log excluded from Git via [`.gitignore`](../../.gitignore). Generate it automatically from Antigravity `transcript.jsonl` files with [`scripts/agent-audit/delegation-report.mjs`](../../scripts/agent-audit/delegation-report.mjs) (which joins parent transcripts for requested model, subagent type, task ID, task category, requested-vs-observed mismatch detection, optional `--flag-mismatch` signaling, and optional per-model USD pricing from a local Git-ignored JSON file such as `.dev/logs/model-prices.json`):

```markdown
| Timestamp (UTC) | Observed model | Source | Tokens (in/cache/out) | Duration | Conversation ID | Requested model | Subagent | Task ID | Task category | Model mismatch |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
```

## Model Routing

> **Note:** This table is intentionally left empty and **must be populated only after collecting real delegation data** via [`scripts/agent-audit/delegation-report.mjs`](../../scripts/agent-audit/delegation-report.mjs) (see also the inactive hook proposal in [DELEGATION_HOOKS_PROPOSAL.md](DELEGATION_HOOKS_PROPOSAL.md)). Do not fill in speculative values before empirical data is reviewed. When calibrating after the first 2–3 real cycles, evaluate **finding quality** (confirmed true findings and differential recall between `Standard` and `Deep` on the same document) alongside token/duration cost — and merge tiers if empirical results show no meaningful difference.

| Task category | Examples | Model |
| :--- | :--- | :--- |
| _TBD_ | _TBD_ | _TBD_ |
