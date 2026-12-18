---
name: github-task-planner
description: >-
  Use this skill whenever the user provides a User Story, feature requirement,
  or development prompt and wants it decomposed into atomic technical tasks
  mirrored between docs/delivery/tasks/, GitHub Issues, and the ProjectElumia
  Delivery GitHub Project v2 Kanban board.
---

# GitHub Task Planner (Dual-Mirror & Kanban Sync)

This skill implements Phase 1–3 of [AGENT_WORKFLOW.md](../../../docs/delivery/AGENT_WORKFLOW.md) using the dual-mirror model:
- **Canonical specifications in Git:** `docs/requirements/user-stories/US-NNNN-<slug>.md` and `docs/delivery/tasks/TASK-NNNN-<slug>.md` (written in **English**).
- **Operational mirror on GitHub:** Repository Issues (`Alessandrop919/ProjectElumia`) and the **ProjectElumia Delivery** Project v2 board (`Project #1`, owner `Alessandrop919`, `https://github.com/users/Alessandrop919/projects/1`).

## Non-Negotiable Guardrails

1. **No invented scope:** Product stories (`US-NNNN`) must trace to approved requirements in `docs/product/PRODUCT_BRIEF.md`. Technical/governance/chore prompts without a User Story must derive strictly from explicit user instructions (set `Parent User Story: N/A (direct user request)` in the task file).
2. **Human Gate before persistence:** Always present the proposed User Story (if applicable) and atomic Task breakdown (IDs, areas, file scopes, dependencies, verification commands, and readiness status) to the user **before** writing permanent files under `docs/` or creating GitHub Issues.
3. **Working branch check:** Before writing repository files, run `git status --short --branch`. If on `main`, ask the user for confirmation before creating/switching to a working branch (`feat/<slug>`, `fix/<slug>`, `docs/<slug>`, or `chore/<slug>`).
4. **Clean working tree:** Never write temporary Issue body files inside the repository working tree; pass body strings directly or place temporary body files in the harness scratch/artifact directory outside the repo.

## Step-by-Step Procedure

### 1. Inspect Context and Assign Sequential IDs

1. Read [AGENTS.md](../../../AGENTS.md), [DEFINITION_OF_READY.md](../../../docs/delivery/DEFINITION_OF_READY.md), [USER_STORY_TEMPLATE.md](../../../docs/templates/USER_STORY_TEMPLATE.md), and [TASK_TEMPLATE.md](../../../docs/templates/TASK_TEMPLATE.md).
2. Check existing files in `docs/requirements/user-stories/`, `docs/delivery/tasks/` (including `docs/delivery/tasks/archive/`), and open/closed GitHub Issues (`gh issue list --state all --limit 100`) to assign the next monotonic IDs (`US-0001`, `TASK-0001`, etc.).
3. Inspect every target workspace (`apps/mobile`, `apps/api`, `supabase`, `packages/api-client`) and its local `AGENTS.md` / `README.md` contracts so `File Scope` lists real paths and prevents parallel file collisions.

### 2. Present Breakdown for Human Approval

Present a concise breakdown table to the user showing:
- Story ID & title (if applicable)
- Each `TASK-NNNN`: title, target area, exact files to create/modify, dependencies (`none` or `TASK-XXXX`), initial status (`Ready` if all [DEFINITION_OF_READY.md](../../../docs/delivery/DEFINITION_OF_READY.md) items pass; otherwise `Draft` or `Blocked`), and any human approvals required (new dependencies, DB schema/RLS changes, or ADRs).

**Stop and wait for explicit user approval** if the breakdown has not been approved yet.

### 3. Write Canonical Markdown Specifications

Once approved by the user:
1. If creating or updating a User Story, write `docs/requirements/user-stories/US-NNNN-<slug>.md` using [USER_STORY_TEMPLATE.md](../../../docs/templates/USER_STORY_TEMPLATE.md).
2. Write each task file `docs/delivery/tasks/TASK-NNNN-<slug>.md` using [TASK_TEMPLATE.md](../../../docs/templates/TASK_TEMPLATE.md) (whose relative links already target `docs/delivery/tasks/`). Keep task specs **compact** (matching the `TASK-0016`–`TASK-0021` style under `docs/delivery/tasks/archive/US-0003/`): do **not** copy-paste full SQL migrations, API schemas, or token tables from approved design documents — link directly to the relevant section in `docs/designs/` or `docs/requirements/user-stories/` (heading or line range, also in the task's `Files to read before starting`) and record only task-specific execution constraints, `File Scope`, and verification commands.
3. Ensure tasks scheduled for parallel execution have **strictly disjoint** `Files to create / modify` sets; otherwise add explicit `Dependencies: TASK-XXXX` to sequence them.
4. In `Verification and Test Plan`, require at least one targeted test that fails if risky logic breaks (complex branches, parsers, auth/RLS, data writes, bug fixes, and boundary values such as empty, zero, and just below/above limits) rather than generic coverage targets; omit artificial tests for trivial changes.

### 4. Create Mirrored GitHub Issues and Add to Project v2 Board

Map area and status labels strictly from the repository taxonomy:
- **Type labels:** `type:story`, `type:task`
- **Area labels:** `area:mobile`, `area:api`, `area:supabase`, `area:api-client`, `area:docs`, `area:root`
- **Status labels & Project `Status` values:**
  - `Draft` -> `status:draft`
  - `Ready` -> `status:ready`
  - `Blocked` -> `status:blocked`

Issue creation applies the `status:*` label; the Project `Status` field is set afterwards by `task-sync` in step 5, once the Tracking Issue number is backfilled.

1. **Create Parent Story Issue (when a `US-NNNN` exists):**
   ```powershell
   $storyUrl = gh issue create `
     --title "US-NNNN: <Short Story Title>" `
     --label "type:story,<area-labels>,status:<draft|ready|blocked>" `
     --body "<English summary + canonical path docs/requirements/user-stories/US-NNNN-slug.md + Acceptance Criteria + Out of Scope>"
   gh project item-add 1 --owner Alessandrop919 --url $storyUrl
   ```

2. **Create Child Task Issues (`TASK-NNNN`):**
   For each task:
   ```powershell
   $taskUrl = gh issue create `
     --title "TASK-NNNN: <Technical Task Title>" `
     --label "type:task,area:<area>,status:<draft|ready|blocked>" `
     --body "<English task mirror: Canonical file path, Parent Story #M, Dependencies, Technical Objective, File Scope, Execution Plan, Verification Commands>"
   gh project item-add 1 --owner Alessandrop919 --url $taskUrl
   ```

3. **Link Sub-Issues to Parent Story Issue (when a Parent Story Issue exists):**
   - Update the Parent Story Issue body (`gh issue edit <story-num> --body ...`) so its `Derived Tasks` checklist references `- [ ] #<task-num> — TASK-NNNN: <Title>`.
   - Attach each task as a native GitHub sub-issue via GraphQL JSON input:
     ```powershell
     $parentNodeId = gh issue view <story-num> --json id --jq .id
     $childNodeId = gh issue view <task-num> --json id --jq .id
     @{
       query = 'mutation($p:ID!,$c:ID!){ addSubIssue(input:{issueId:$p,subIssueId:$c}){ issue{number} subIssue{number} } }'
       variables = @{ p = $parentNodeId; c = $childNodeId }
     } | ConvertTo-Json -Depth 4 | gh api graphql --input -
     ```

### 5. Backfill Issue Numbers and Update `docs/INDEX.md`

1. Update `` - **Tracking Issue:** `#N` `` (backticks required by `task-sync`; same for parent `#M`) in `docs/requirements/user-stories/US-NNNN-<slug>.md` and `docs/delivery/tasks/TASK-NNNN-<slug>.md`.
2. For each new Story and Task run `node scripts/task-sync.mjs <US-NNNN|TASK-NNNN> <draft|ready|blocked>` to set the Project `Status` field (it also syncs the file line and label).
3. Register the newly created permanent User Story document in [docs/INDEX.md](../../../docs/INDEX.md) per Maintenance Rule 1; task files are not indexed.
4. Do **not** run `git commit` or `git push` unless explicitly instructed by the user. Report the created local files, Issue URLs, and Project board link (`https://github.com/users/Alessandrop919/projects/1`).
