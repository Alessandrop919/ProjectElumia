---
name: github-task-runner
description: >-
  Use this skill when the user asks to execute, solve, or run Ready tasks (for
  a User Story, specific TASK-NNNN IDs, or the ready backlog) using isolated
  subagents while keeping docs/delivery/tasks/, GitHub Issues, and the
  ProjectElumia Delivery Project v2 board synchronized.
---

# GitHub Task Runner (Isolated Subagent Orchestration)

This skill executes Phases 4–7 of [AGENT_WORKFLOW.md](../../../docs/delivery/AGENT_WORKFLOW.md) across `Ready` tasks while keeping local task specifications (`docs/delivery/tasks/TASK-NNNN-<slug>.md`), GitHub Issues, and the **ProjectElumia Delivery** Project v2 board (`https://github.com/users/Alessandrop919/projects/1`) synchronized. Every status change uses `node scripts/task-sync.mjs <TASK-NNNN|US-NNNN> <draft|ready|in-progress|in-review|blocked|done> [--dry-run]`, which updates the task file, the Issue label, and the board in one run.

## Non-Negotiable Guardrails

1. **Local Delivery Gate (No Autonomous Git Mutations):** Never run `git commit`, `git push`, branch deletion, or `gh pr create` without explicit user instruction ([AGENTS.md](../../../AGENTS.md)). Verified changes stay in the local working tree and tasks move to `In Review`, reserving `Done` / Issue closure for final human confirmation or PR merge.
2. **Protected `main` Check:** Before starting any task, inspect `git status --short --branch`. If the active branch is `main` (or `master`), **stop** and ask the user to confirm creating/switching to a working branch (`feat/<slug>`, `fix/<slug>`, `docs/<slug>`, or `chore/<slug>`).
3. **Definition of Ready Enforcement:** Never start a task whose status is `Draft` or `Blocked`, whose `Dependencies` are not yet `In Review`/`Done`, or that requires unapproved dependencies, DB migrations/RLS changes, or ADRs without prior human approval.
4. **Strict Context Isolation for Review:** Every completed implementation must be audited by a fresh isolated reviewer with zero author conversation history ([AGENT_TOOLING.md](../../../docs/operations/AGENT_TOOLING.md)); this applies even when the orchestrator implemented the task itself.
5. **No Repository Scratch Files:** Never create temporary files inside the repository working tree; write temporary files (e.g., for `gh issue comment --body-file`) only in the harness scratch directory outside the repository.
6. **Subagent Model Selection & Traceability:** Before spawning any implementer or reviewer, resolve its tier and concrete model per [MODEL_ROUTING.md](../../../docs/operations/MODEL_ROUTING.md) (tiers, Mandatory Deep scopes, reviewer floor, escalation, Rules 7–8) and always pass the model explicitly. Once per wave, take the observed model for the footer (handoff comment and final report) `[agent=... | model=... | source=VERIFIED | task=TASK-NNNN]` from `.dev/logs/delegations.md` where the harness writes it; otherwise from the subagent transcript; report `model=unknown | source=UNAVAILABLE` if neither is readable. Never edit that log by hand.

## Orchestration Procedure

### 1. Discover and Schedule Eligible Tasks

1. List candidates: `gh issue list --label "type:task" --label "status:ready" --json number,title,labels,url`.
2. Read each `docs/delivery/tasks/TASK-NNNN-<slug>.md` and verify [DEFINITION_OF_READY.md](../../../docs/delivery/DEFINITION_OF_READY.md).
3. Partition into waves. A parallel wave (max 5) is allowed only when tasks have no mutual `Dependencies`, completely disjoint `Files to create / modify` (including manifests/lockfiles), **and belong to different areas**: whole-project checks (`npx tsc --noEmit`, `npx jest`, `uv run pytest`) see other implementers' half-finished edits in the shared working tree, so never run two implementers in the same area at once. Otherwise run sequentially.

### 2. Mark Wave Tasks `In Progress`

For each task in the wave: `node scripts/task-sync.mjs TASK-NNNN in-progress`.

### 3. Implement and Verify

Single-file mechanical tasks (Economy tier, e.g., README/INDEX sync) are implemented by the orchestrator itself, with no spawned implementer; the independent review in step 4 still runs. For all other tasks, spawn one isolated implementer per task with the model resolved from its tier, and a self-contained prompt containing:
- Path to the task file, root [AGENTS.md](../../../AGENTS.md), the area `AGENTS.md`, and relevant EGM `README.md` contracts; point to design/story documents only by the heading or line range cited in `File Scope`.
- Instructions to: edit **only** files in `File Scope` (updating impacted `README.md` contracts); follow the minimal-diff, systematic-debugging, and `shortcut:` rules of [AGENTS.md](../../../AGENTS.md), stopping as `Blocked` after 2 failed fix attempts; never modify approved docs in `docs/product/`, `docs/requirements/`, `docs/designs/`, `docs/architecture/`, nor run `git commit` / `git push`; run every check mandated by the area's `AGENTS.md` (and [packages/api-client/README.md](../../../packages/api-client/README.md) when OpenAPI changes) after the final edit without automatic package downloads; return the handoff report defined in the `Handoff Rules` section of [AGENT_WORKFLOW.md](../../../docs/delivery/AGENT_WORKFLOW.md).

**On a blocker** (instruction conflict, missing requirement, unapproved dependency, schema/security gate): run `node scripts/task-sync.mjs TASK-NNNN blocked`, post an Issue comment stating the required human decision, and halt dependent tasks.

### 4. Run Isolated Independent Review

When checks pass, spawn a **fresh** isolated reviewer with a model at a tier **at least equal to the implementer's** (`Deep` for Mandatory Deep scopes). Its prompt carries only: the task file path (and parent `US-NNNN` if any), the list of changed files, a short summary of the check output, and on round 2+ a compact `Decisions already made` list of findings rejected as proven *false positive* or *intended* (backed by code, ADR, or spec). The reviewer follows [REVIEW_RUBRIC.md](../../../docs/delivery/REVIEW_RUBRIC.md) and [DEFINITION_OF_DONE.md](../../../docs/delivery/DEFINITION_OF_DONE.md) and inspects the diff itself with read-only Git; do not paste the diff.

If it reports blocking findings (`Must fix` or in-scope `Should fix`): judge each (*real*, *false positive*, or *intended*), record rejected ones in `Decisions already made`, route real ones to an implementer within scope, re-run all area checks, and re-review with a fresh reviewer (max 3 iterations, then escalate as `Blocked`).

### 5. Synchronize Completion to `In Review`

1. In the task file, check the completed `Operational Checklist (DoR / DoD)` items and record the review verdict.
2. Update [docs/INDEX.md](../../../docs/INDEX.md) if permanent documents or `README.md` contracts were added (task files are not indexed).
3. Post an English handoff comment on the Issue (body file in the scratch directory): summary and touched files; verification commands with observed outputs; review verdict, resolved findings, `Nice to have` items; `Not checked / Skipped` (1–2 lines or `none`); the traceability footer; and that changes are verified locally on branch `<branch-name>` awaiting the Human Gate.
4. Run `node scripts/task-sync.mjs TASK-NNNN in-review`.
5. When every task of a parent `US-NNNN` is `In Review`, run `node scripts/task-sync.mjs US-NNNN in-review`.

### 6. Final Report & Closure Gate

1. Run `git status --short --branch` to confirm no scratch artifacts and only expected files changed.
2. Report to the user with links to modified files, Issues, and the board.
3. Wait for explicit user instruction before committing, pushing, opening a PR, or marking `Done`. On confirmation: `node scripts/task-sync.mjs TASK-NNNN done`, then `node scripts/task-sync.mjs archive TASK-NNNN <US-NNNN|misc>` (it moves the file and rewrites its relative links), and update the `Derived Tasks` links in `docs/requirements/user-stories/US-NNNN-*.md` to the archived paths by hand (the script does not).
