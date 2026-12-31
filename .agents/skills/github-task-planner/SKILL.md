---
name: github-task-planner
description: >-
  Use this skill whenever the user provides a User Story, feature requirement,
  or development prompt and wants it decomposed into atomic technical tasks
  mirrored between docs/delivery/tasks/, GitHub Issues, and the ProjectElumia
  Delivery GitHub Project v2 Kanban board.
---

# GitHub Task Planner (Dual-Mirror & Kanban Sync)

This skill implements Phase 1–3 of [docs/delivery/AGENT_WORKFLOW.md](../../../docs/delivery/AGENT_WORKFLOW.md) using the dual-mirror model:
- **Canonical specifications in Git:** `docs/requirements/user-stories/US-NNNN-<slug>.md` and `docs/delivery/tasks/TASK-NNNN-<slug>.md` (written in **English**).
- **Operational mirror on GitHub:** Repository Issues (`Alessandrop919/ProjectElumia`) and the **ProjectElumia Delivery** Project v2 board (`Project #1`, owner `Alessandrop919`, `https://github.com/users/Alessandrop919/projects/1`).

## Non-Negotiable Guardrails

1. **No invented scope:** Product stories (`US-NNNN`) must trace to approved requirements in `docs/product/PRODUCT_BRIEF.md`. Technical/governance/chore prompts without a User Story must derive strictly from explicit user instructions (set `Parent User Story: N/A (direct user request)` in the task file).
2. **Human Gate before persistence:** Always present the proposed User Story (if applicable) and atomic Task breakdown (IDs, areas, file scopes, dependencies, verification commands, and readiness status) to the user **before** writing permanent files under `docs/` or creating GitHub Issues.
3. **Repository Gates:** the gates in [AGENTS.md](../../../AGENTS.md) apply; Git mutations follow its PR-based delivery rule.

## Step-by-Step Procedure

### 1. Inspect Context and Assign Sequential IDs

1. Read [AGENTS.md](../../../AGENTS.md), [docs/delivery/DEFINITION_OF_READY.md](../../../docs/delivery/DEFINITION_OF_READY.md), [docs/templates/USER_STORY_TEMPLATE.md](../../../docs/templates/USER_STORY_TEMPLATE.md), and [docs/templates/TASK_TEMPLATE.md](../../../docs/templates/TASK_TEMPLATE.md).
2. Check existing files in `docs/requirements/user-stories/`, `docs/delivery/tasks/` (including `docs/delivery/tasks/archive/`), and open/closed owner-authored GitHub Issues (`gh issue list --author Alessandrop919 --state all --limit 100`) to assign the next monotonic IDs (`US-0001`, `TASK-0001`, etc.).
3. Inspect every target workspace (`apps/mobile`, `apps/api`, `supabase`, `packages/api-client`) and its local `AGENTS.md` / `README.md` contracts so `File Scope` lists real paths and prevents parallel file collisions.

### 2. Present Breakdown for Human Approval

Present a concise breakdown table to the user showing:
- Story ID & title (if applicable)
- Each `TASK-NNNN`: title, target area, exact files to create/modify, `Size` (`<files> files / ~<lines> lines`), dependencies (`none` or `TASK-XXXX`), planned PR, initial status (`Ready` if all [docs/delivery/DEFINITION_OF_READY.md](../../../docs/delivery/DEFINITION_OF_READY.md) items pass; otherwise `Draft` or `Blocked`), and any human approvals required (new dependencies, DB schema/RLS changes, or ADRs).

A User Story with more than 5 tasks is delivered as sequential PRs, one per area (default order: `supabase`, `apps/api` with the regenerated client, `apps/mobile`, `docs`), each with at most 5 tasks, green, and mergeable on its own; an area with more than 5 tasks gets several PRs. User-facing entry points ship in the last `apps/mobile` PR.

Split any task whose `Size` exceeds a limit of [docs/delivery/DEFINITION_OF_READY.md](../../../docs/delivery/DEFINITION_OF_READY.md) item `11` before presenting it; never present an over-limit task.

**Stop and wait for explicit user approval** if the breakdown has not been approved yet.

### 3. Write Canonical Markdown Specifications

Once approved by the user:
1. If creating or updating a User Story, write `docs/requirements/user-stories/US-NNNN-<slug>.md` using [docs/templates/USER_STORY_TEMPLATE.md](../../../docs/templates/USER_STORY_TEMPLATE.md).
2. Write each task file `docs/delivery/tasks/TASK-NNNN-<slug>.md` using [docs/templates/TASK_TEMPLATE.md](../../../docs/templates/TASK_TEMPLATE.md) (whose relative links already target `docs/delivery/tasks/`), recording the approved `Size estimate` and, when a story is split, a `- **Planned PR:** <k>/<n>` header line. Keep task specs **compact** (matching the `TASK-0016`–`TASK-0021` style under `docs/delivery/tasks/archive/US-0003/`): do **not** copy-paste full SQL migrations, API schemas, or token tables from approved design documents — link directly to the relevant section in `docs/designs/` or `docs/requirements/user-stories/` (heading or line range, also in the task's `Files to read before starting`) and record only task-specific execution constraints, `File Scope`, and verification commands.
3. Ensure tasks scheduled for parallel execution have **strictly disjoint** `Files to create / modify` sets; otherwise add explicit `Dependencies: TASK-XXXX` to sequence them.
4. In `Verification and Test Plan`, require at least one targeted test that fails if risky logic breaks (complex branches, parsers, auth/RLS, data writes, bug fixes, and boundary values such as empty, zero, and just below/above limits) rather than generic coverage targets; omit artificial tests for trivial changes.

### 4. Create Mirrored GitHub Issues, Link Sub-Issues, and Sync Board

Use the repository label taxonomy in `Area / Workspace` or `Impacted Areas` (`apps/mobile` -> `area:mobile`, `apps/api` -> `area:api`, `supabase` -> `area:supabase`, `packages/api-client` -> `area:api-client`, `docs` -> `area:docs`, `root` -> `area:root`; status `Draft` -> `status:draft`, `Ready` -> `status:ready`, `Blocked` -> `status:blocked`).

Create the Parent Story Issue first (if creating a `US-NNNN`) so its `Tracking Issue` `#M` is backfilled before child tasks run:

```sh
node scripts/task-sync.mjs create-issue US-NNNN <draft|ready|blocked> --summary "<one-line summary>"
node scripts/task-sync.mjs create-issue TASK-NNNN <draft|ready|blocked> --summary "<one-line summary>"
```

In one cross-shell run (supporting `--dry-run`, and refusing duplicates if `` - **Tracking Issue:** `#N` `` is already numeric), `create-issue` derives the title and labels from the canonical Markdown file, creates the GitHub Issue, adds it to Project `#1` (`Alessandrop919`), backfills `` - **Tracking Issue:** `#N` `` and `Status` in the file, sets the Project `Status` field, and — for child tasks with a numeric Parent User Story `#M` — attaches the native GitHub sub-issue (`addSubIssue`) and updates the parent story's `Derived Tasks` checklist/link.

### 5. Update `docs/INDEX.md` and Deliver Planning Files

1. Register any newly created permanent User Story document in [docs/INDEX.md](../../../docs/INDEX.md) per Maintenance Rule 1; task files are not indexed.
2. After approval, the planner may branch from an up-to-date `origin/main`, commit the planning files, and push without force, as [AGENTS.md](../../../AGENTS.md) allows. It does not open a PR (the runner opens it with the first implemented task), except when tasks will run in parallel sessions or in several PRs: then it delivers the planning files first in a docs-only PR, because each execution branch starts from `origin/main`. It never merges.
3. Report the created local files, Issue URLs, and Project board link (`https://github.com/users/Alessandrop919/projects/1`).
