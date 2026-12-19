---
name: github-task-runner
description: >-
  Use this skill when the user asks to execute, solve, or run Ready tasks (for
  a User Story, specific TASK-NNNN IDs, or the ready backlog) using isolated
  subagents while keeping docs/delivery/tasks/, GitHub Issues, and the
  ProjectElumia Delivery Project v2 board synchronized.
---

Read [.agents/skills/github-task-runner/SKILL.md](../../../.agents/skills/github-task-runner/SKILL.md) in full and follow it exactly (repository-root paths apply directly; relative links resolve from `.agents/skills/github-task-runner/`).
All human approval gates in `AGENTS.md` still apply.

## Claude Code term mapping

| In the canonical skill | In Claude Code |
| :--- | :--- |
| isolated implementer | the `area-implementer` agent (never a fork); skip it for Economy single-file tasks, per `Task Size and Context Budget` in `docs/operations/harness/claude-code.md` |
| isolated reviewer | the `independent-reviewer` agent; pass the task path, changed-file list and check-output summary, not the diff: it reads Git itself through a read-only hook |
| reviewer reuse (rounds 2+) | `SendMessage` to the same `independent-reviewer` agent with the fix delta and `Decisions already made` |
| session budget numbers | `Task Size and Context Budget` in `docs/operations/harness/claude-code.md` |
| model | the `model` and `effort` parameters of the `Agent` tool, always set explicitly per `docs/operations/harness/claude-code.md` |
| harness delegation log/report | `.dev/logs/delegations.md`, written by the `SubagentStop` hook; read its last rows once per wave. If a row is missing, report `model=unknown \| source=UNAVAILABLE` |
