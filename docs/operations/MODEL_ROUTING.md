# Model Selection & Delegation Routing (`MODEL_ROUTING.md`)

Harness-neutral model-tiering and delegation traceability policy for `ProjectElumia`. Concrete models, effort levels, and log formats live in one file per harness: [harness/antigravity.md](harness/antigravity.md) and [harness/claude-code.md](harness/claude-code.md). Harness-wide EGM tooling and portability rules live in [AGENT_TOOLING.md](AGENT_TOOLING.md); provider-neutral workflow phases live in [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md).

## Decision Rules

1. **Declare the choice:** state the selected tier and resolved model in every subagent handoff and in the final task report.
2. **Escalation:** escalate one tier only for capability failures (incorrect output, failing independent review twice, or inability to complete a well-specified task). For document reviews, if a `Standard` Goldfish returns **zero findings on the first pass** of a non-trivial design document, treat that as a false-negative signal and re-run on `Deep` (this does not apply to subsequent passes after findings have been resolved). Blockers caused by missing requirements, permissions, or conflicting documents are never escalated: report them per [AGENT_WORKFLOW.md](../delivery/AGENT_WORKFLOW.md). If a `Deep` subagent fails, stop and ask the user.
   - After `Major` or blocking findings on a design are fixed, run one confirmation pass by an isolated reviewer on the changed sections only, before the Human Gate.
3. **Reviewer floor:** an independent reviewer of a change must run at a tier at least equal to the implementer's tier (subject to any harness-specific model cap in the active `harness/` file).
4. **No silent fallback:** on quota or availability errors, report to the user instead of switching models autonomously.
5. **Precedence:** explicit user instruction > skill- or harness-mandated model > this document and its harness mappings.
6. **Portability:** concrete model identifiers live only in the `harness/` files and harness configuration (e.g., `.claude/agents/`); never in this document, `AGENTS.md`, `docs/delivery/*`, or `docs/templates/*`. Abstract tier names may be referenced elsewhere.
7. **Delegation traceability:**
   - Subagents have no access to their own verified model ID and **never** emit traceability footers (nor guess their model).
   - Only the Elephant (orchestrator) emits verified delegation footers:
     `[agent=<name> | model=<id> | source=<VERIFIED|DECLARED|SELF-REPORTED|UNAVAILABLE> | task=<id>]`
     in GitHub Issue handoff comments and wave completion reports whenever delegations occurred (`VERIFIED` = observed in the runtime transcript or harness-written delegation log; `DECLARED` = declared from explicit harness/UI selection when no transcript exists; `SELF-REPORTED` = unverified self-claim, never authoritative; `UNAVAILABLE` = transcript/log missing or unreadable). When no delegations occurred, no subagent footer is emitted.
   - Where the harness writes a delegation log automatically, read it instead of parsing transcripts manually; never edit any delegation log by hand. Where the harness documents an on-demand delegation report, generate it via the documented script instead of guessing.
   - If a transcript or delegation log is missing or unreadable, report `model=unknown | source=UNAVAILABLE`. Never fill the field from memory, from the tier table, or from a subagent's self-report.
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
| **Economy** | Mechanical, low-ambiguity work: a single file, a narrow `File Scope`, small code/config/doc edits, no new logic branches. | `research` lookups and directory scouting; running checks/linters and reporting results verbatim. Single-file mechanical edits are done inline by the orchestrator, not by a spawned implementer. |
| **Standard** | Multi-file changes or non-trivial logic within a single area; rubric-driven reviews; synthesis and browser UI flows. | `Area Implementer` (single-area multi-file tasks); `Independent Reviewer` (for Standard-tier changes, per Reviewer floor: a Standard change is reviewed at Standard, except under the `Mandatory Deep` exception below); `egm-structural`, `egm-style`, `egm-comprehension`, `egm-codebase-details`, `egm-synthesizer`, `egm-bootstrap-orchestrator`; `browser` UI tasks. |
| **Deep** | Open-ended reasoning, trade-offs, cross-area design, or anything security-sensitive. | `egm-design`, `egm-zoom-out`, `egm-implementation-readiness`, `egm-inventive-catalyst`; `Independent Reviewer` for Deep / Mandatory Deep changes and the `Mandatory Deep` exception only; ADR/design authoring; threat modeling. |

**Mandatory Deep (regardless of size):** changes to `supabase/` migrations (especially irreversible data migrations), RLS policies, RBAC/permissions, Auth/Storage configuration, secrets handling, CI/CD workflows with secrets (`.github/workflows/`), API authentication, authorization and validation of user-owned data, or adding or upgrading dependencies.

Exception: a read-only endpoint on user-owned data, with no change to authentication, RLS, or schema and no other Mandatory Deep item, uses a `Standard` implementer and a `Deep` reviewer. Every other Mandatory Deep scope keeps a `Deep` implementer and reviewer.

When in doubt between two tiers, pick the lower one and rely on escalation (Rule 2), except for Mandatory Deep scopes.

## Task Size and Context Budget

Harness-specific context thresholds, startup token measurements, and tool-name mappings live in the active `harness/` file ([harness/antigravity.md](harness/antigravity.md), [harness/claude-code.md](harness/claude-code.md)).

- **Size thresholds:** see [DEFINITION_OF_READY.md](../delivery/DEFINITION_OF_READY.md) item `11`.
- **Delegation limits:**
  - Depth 1 (orchestrator -> subagent); only coordination workers in harnesses that support nesting spawn children.
  - Wave max 3, one task per area.
  - Review max 3 rounds; round 2+ continues the same `Independent Reviewer` with only the fix delta and `Decisions already made`.
  - Never delegate work under ~5 tool calls (except the mandatory independent review, which is never skipped to save tokens); single-file mechanical edits at `Economy` are done inline by the orchestrator.
- **Session budget:** one orchestrator session handles at most 1 User Story, 4 tasks, or 2 waves (or stops earlier upon reaching the context-window threshold in the active `harness/` file). At that point, the orchestrator finishes the current task's delivery per [AGENTS.md](../../AGENTS.md), then stops and proposes a new session with the handoff below, or context compaction when the next step relies on unsaved state.
- **Proactive isolation triggers** (propose; do not ask whether to propose):
  - 2 or more independent `Ready` tasks in different areas -> one session each.
  - Exploration over 10 files or 3 searches -> read-only scout subagent at `Economy`.
  - Refactor or rename over 5 files -> stop and re-plan.
  - Full-suite loop over 3 runs -> `Economy` check-runner subagent.
  - Task reaches `In Review` and the next one is independent -> new session.
  - 2 failed fix attempts -> stop and report.
- **Handoff micro-template** (max ~15 lines): branch @ hash and tree state; task and status; PR link; approved gates; objective; read-only paths; done-when; stop-if.

## Model Routing

Calibrate tiers only from real delegation data collected by the hooks and reporting scripts described in the harness files ([harness/antigravity.md](harness/antigravity.md#delegation-audit-hooks), [harness/claude-code.md](harness/claude-code.md#model-precedence-and-traceability)); do not add speculative per-category values. After the first 2–3 real cycles, evaluate **finding quality** (confirmed true findings and differential recall between `Standard` and `Deep` on the same document) alongside token/duration cost, and merge tiers if results show no meaningful difference. After 5 tasks under the `Mandatory Deep` read-only exception, compare them with previous `Deep` implementations (cost, blocking findings, rounds), then keep or withdraw it.
