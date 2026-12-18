# Model Selection & Delegation Routing (`MODEL_ROUTING.md`)

Harness-neutral model-tiering and delegation traceability policy for `ProjectElumia`. Concrete models, effort levels, and log formats live in one file per harness: [harness/antigravity.md](harness/antigravity.md) and [harness/claude-code.md](harness/claude-code.md). Harness-wide EGM tooling and portability rules live in [AGENT_TOOLING.md](AGENT_TOOLING.md); provider-neutral workflow phases live in [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md).

## Decision Rules

1. **Declare the choice:** state the selected tier and resolved model in every subagent handoff and in the final task report.
2. **Escalation:** escalate one tier only for capability failures (incorrect output, failing independent review twice, or inability to complete a well-specified task). For document reviews, if a `Standard` Goldfish returns **zero findings on the first pass** of a non-trivial design document, treat that as a false-negative signal and re-run on `Deep` (this does not apply to subsequent passes after findings have been resolved). Blockers caused by missing requirements, permissions, or conflicting documents are never escalated: report them per [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md). If a `Deep` subagent fails, stop and ask the user.
3. **Reviewer floor:** an independent reviewer of a change must run at a tier at least equal to the implementer's tier.
4. **No silent fallback:** on quota or availability errors, report to the user instead of switching models autonomously.
5. **Precedence:** explicit user instruction > skill- or harness-mandated model > this document and its harness mappings.
6. **Portability:** concrete model identifiers live only in the `harness/` files and harness configuration (e.g., `.claude/agents/`); never in this document, `AGENTS.md`, `docs/delivery/*`, or `docs/templates/*`. Abstract tier names may be referenced elsewhere.
7. **Delegation traceability:**
   - The Elephant's final output **must** end with the traceability footer:
     `[agent=<name> | model=<id> | source=<VERIFIED|DECLARED|SELF-REPORTED|UNAVAILABLE> | task=<id>]`
     where `VERIFIED` = observed in the runtime transcript, `DECLARED` = declared from explicit harness/UI selection when no transcript exists, `SELF-REPORTED` = unverified self-claim (never authoritative), and `UNAVAILABLE` = transcript missing or unreadable.
   - Subagents have no access to their own verified model ID and **must not** guess it. They emit `model=unknown | source=UNAVAILABLE`, or omit the footer when the Elephant writes it.
   - The Elephant writes **only** the traceability footer. Where the harness file documents a delegation log, generate it on demand; never edit it by hand. Where the harness writes the delegation log automatically, read it instead of the transcript.
   - If a transcript is missing or unreadable, report `model=unknown | source=UNAVAILABLE`. Never fill the field from memory, from the tier table, or from the subagent's self-report.
8. **Explicit model on every delegation:**
   - Every delegation **must** pass an explicit model, resolved from its tier through the active harness file. Never omit it to fall back silently, even when the parent already runs at the intended tier.
   - Any delegation with an omitted model is a policy violation and **must** be flagged in the handoff report.

## Primary Session (Elephant) Model Selection

The Elephant (parent conversation) should not stay pinned to the heaviest model across every phase. Match the primary session's capability tier to the current workflow phase in [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md), then resolve it via the active harness file:

| Workflow Phase | Abstract Tier | Rationale |
| :--- | :--- | :--- |
| **Phases 1–2 — Ideation, Design & ADR** (`egm-brainstorm`, `egm-draft`, threat modeling, cross-stack blockers) | **Deep** | Open-ended architectural trade-offs and prevention of expensive downstream flaws. |
| **Phase 3 — Planning & Complex Resolution** (`github-task-planner`, complex `egm-resolve`) | **Standard–High** *(or **Deep** if architectural choices remain open)* | Balances structural consistency with speed when decomposing approved designs into atomic tasks. |
| **Phases 4–6 — Scoped Execution & Orchestration** (`github-task-runner`, `egm-lite`, implementation waves, lint/test loops) | **Standard** | Specifications are frozen: maximizes per-turn efficiency, lowers latency, and preserves Deep quota for critical Goldfish reviews and Mandatory Deep scopes. |

## Subagent Model Selection

Subagents must not implicitly inherit the parent conversation's model. For each subagent, the orchestrating agent selects an abstract capability tier using the criteria below, then resolves it through the active harness file.

### Tier Criteria

| Tier | Use for | Typical roles |
| :--- | :--- | :--- |
| **Economy** | Mechanical, low-ambiguity work: a single file, a narrow `File Scope`, small code/config/doc edits, no new logic branches. | Small-task implementers (single-file mechanical edits); `research` lookups and directory scouting; running checks/linters and reporting results verbatim. |
| **Standard** | Multi-file changes or non-trivial logic within a single area; rubric-driven reviews; synthesis and browser UI flows. | `Area Implementer` (single-area multi-file tasks); `Independent Reviewer` (for Standard-tier changes, per Reviewer floor); `egm-structural`, `egm-style`, `egm-comprehension`, `egm-codebase-details`, `egm-synthesizer`, `egm-bootstrap-orchestrator`; `browser` UI tasks. |
| **Deep** | Open-ended reasoning, trade-offs, cross-area design, or anything security-sensitive. | `egm-design`, `egm-zoom-out`, `egm-implementation-readiness`, `egm-inventive-catalyst`; `Independent Reviewer` for Deep / Mandatory Deep changes; ADR/design authoring; threat modeling. |

**Mandatory Deep (regardless of size):** changes to `supabase/` migrations (especially irreversible data migrations), RLS policies, RBAC/permissions, Auth/Storage configuration, secrets handling, CI/CD workflows with secrets (`.github/workflows/`), API trust boundaries, or dependency manifests and lockfiles.

When in doubt between two tiers, pick the lower one and rely on escalation (Rule 2), except for Mandatory Deep scopes.

## Model Routing

> **Note:** This table is intentionally left empty and **must be populated only after collecting real delegation data** by the means described in the harness files (see also the inactive hook proposal in [harness/antigravity.md](harness/antigravity.md#delegation-audit-hooks-proposal--not-active)). Do not fill in speculative values before empirical data is reviewed. When calibrating after the first 2–3 real cycles, evaluate **finding quality** (confirmed true findings and differential recall between `Standard` and `Deep` on the same document) alongside token/duration cost — and merge tiers if empirical results show no meaningful difference.

| Task category | Examples | Tier |
| :--- | :--- | :--- |
| _TBD_ | _TBD_ | _TBD_ |
