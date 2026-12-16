---
name: github-task-runner
description: >-
  Use this skill when the user asks to execute, solve, or run Ready tasks (for
  a User Story, specific TASK-NNNN IDs, or the ready backlog) using isolated
  subagents while keeping docs/delivery/tasks/, GitHub Issues, and the
  ProjectElumia Delivery Project v2 board synchronized.
---

Read `.agents/skills/github-task-runner/SKILL.md` in full and follow it exactly.
That file is the single source of truth; resolve its relative links from its own directory.
All human approval gates in `AGENTS.md` still apply.

## Claude Code term mapping

| In the canonical skill | In Claude Code |
| :--- | :--- |
| `self` implementer subagent | a fresh `general-purpose` agent (never a fork) |
| `egm-codebase-details` / `research` / `self` reviewer | `egm:egm-codebase-details`, or a fresh `general-purpose` agent told to stay read-only |
| `workspace="inherit"` | the current working directory, without worktree isolation |
| `Model` parameter | the `model` parameter of the `Agent` tool, always set explicitly |
| `transcript.jsonl`, `delegation-report.mjs` | the script does not read Claude transcripts: report `model=unknown \| source=UNAVAILABLE` unless you actually read the observed model in the subagent transcript |

`docs/operations/MODEL_ROUTING.md` has no Claude Code model mapping yet. Apply its tier
criteria, then state the proposed model per tier and wait for the user's confirmation
before the first delegation. This confirms the models only; the standing review request
in `AGENTS.md` is unchanged.
