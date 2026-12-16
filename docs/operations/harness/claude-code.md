# Claude Code Model Mapping (`harness/claude-code.md`)

Claude Code resolution of the tiers defined in [MODEL_ROUTING.md](../MODEL_ROUTING.md), which owns all routing rules.

## Primary Session

| Workflow Phase | Model | Effort |
| :--- | :--- | :--- |
| **Phases 1–2** | Opus 5.5 | `medium` |
| **Phase 3** | Opus 5.5 | `medium` |
| **Phases 4–6** | Sonnet 5.5 | `medium` |

## Subagents

Pass both `model` and `effort` in every `Agent` call:

| Tier | `model` | `effort` | Notes |
| :--- | :--- | :--- | :--- |
| Economy | `haiku` | `medium` | Lookups, check runs, and single-file mechanical edits. |
| Standard | `sonnet` | `medium` | Single-area implementers, rubric-driven Goldfish reviewers, `egm-synthesizer`, `egm-bootstrap-orchestrator`, and browser UI tasks. |
| Deep | `opus` | `medium` | `egm-design`, `egm-zoom-out`, `egm-implementation-readiness`, `egm-inventive-catalyst`, ADRs, threat modeling, and every Mandatory Deep scope. |

### `high` Effort Exceptions

Use `opus` with `high` only in these cases, and only after the user confirms it for that task:

1. Irreversible or destructive migrations on existing data.
2. An `opus` / `medium` subagent already failed a well-specified task. Rule 2 requires stopping to ask the user; `high` is one of the options to offer.

Ordinary RLS, Auth, and permission changes stay at `medium`. The reviewer floor (Rule 3) compares tiers, not effort levels.

## Project Agents

| Agent | Role | Defaults |
| :--- | :--- | :--- |
| [`area-implementer`](../../../.claude/agents/area-implementer.md) | Area Implementer | `sonnet` / `medium` |
| [`independent-reviewer`](../../../.claude/agents/independent-reviewer.md) | Independent Reviewer (read-only, no terminal) | `opus` / `medium` |

- The defaults are a safety net, not a substitute for explicit values: launch `area-implementer` with `opus` for Mandatory Deep tasks, and `independent-reviewer` with `sonnet` for Standard changes.
- The reviewer cannot run commands: the caller provides the diff and the check output.

## Delegation Threshold

Do not delegate work that takes only a few tool calls: startup alone cost 34,010 tokens (`Explore`) and 47,723 tokens (`general-purpose`) when measured on `2026-12-16`. The mandatory independent review is never skipped to save tokens.

## Model Precedence and Traceability

- The `model` passed in the call overrides the agent definition, which overrides the parent session's model ([documentation](https://code.claude.com/docs/en/sub-agents)). Exception: `CLAUDE_CODE_SUBAGENT_MODEL_FORCE` overrides both; do not set it.
- EGM agents declare no model, so omitting it makes them inherit one. Passing one works: a smoke test launching `egm-style` with `haiku` from an Opus session ran on Haiku (`VERIFIED`, `2026-12-16`).
- `scripts/agent-audit/delegation-report.mjs` does not read Claude Code transcripts. Report `source=VERIFIED` only after reading the observed model in the subagent transcript, otherwise `model=unknown | source=UNAVAILABLE`.
