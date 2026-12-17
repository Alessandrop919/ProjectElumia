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
| `self` implementer subagent | the `area-implementer` agent (never a fork) |
| `egm-codebase-details` / `research` / `self` reviewer | the `independent-reviewer` agent; include the diff and check output in its prompt, since it has no terminal |
| `workspace="inherit"` | the current working directory, without worktree isolation |
| `Model` parameter | the `model` and `effort` parameters of the `Agent` tool, always set explicitly per `docs/operations/harness/claude-code.md` |
| `transcript.jsonl`, `delegation-report.mjs` | for Claude transcripts run the script with `--claude-dir <project dir>`; report `model=unknown \| source=UNAVAILABLE` unless the observed model was actually read from the subagent transcript |
