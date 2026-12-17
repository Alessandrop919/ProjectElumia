---
name: github-task-runner
description: >-
  Use this skill when the user asks to execute, solve, or run Ready tasks (for
  a User Story, specific TASK-NNNN IDs, or the ready backlog) using isolated
  subagents while keeping docs/delivery/tasks/, GitHub Issues, and the
  ProjectElumia Delivery Project v2 board synchronized.
---

# GitHub Task Runner (Isolated Subagent Orchestration)

This skill executes Phases 4–7 of [AGENT_WORKFLOW.md](../../../docs/delivery/AGENT_WORKFLOW.md) across `Ready` tasks while keeping local task specifications (`docs/delivery/tasks/TASK-NNNN-<slug>.md`), GitHub Issues, and the **ProjectElumia Delivery** Project v2 board (`Project #1`, owner `Alessandrop919`, `https://github.com/users/Alessandrop919/projects/1`) synchronized in real time.

## Non-Negotiable Guardrails

1. **Local Delivery Gate (No Autonomous Git Mutations):** Never run `git commit`, `git push`, branch deletion, or `gh pr create` without explicit user instruction ([AGENTS.md](../../../AGENTS.md)). Subagents leave verified changes in the local working tree and move completed tasks to `In Review` (`status:in-review`), reserving `Done` / Issue closure for final human confirmation or PR merge.
2. **Protected `main` Check:** Before starting any task, inspect `git status --short --branch`. If the active branch is `main` (or `master`), **stop** and ask the user to confirm creating/switching to a working branch (`feat/<slug>`, `fix/<slug>`, `docs/<slug>`, or `chore/<slug>`).
3. **Definition of Ready Enforcement:** Never start a task whose status is `Draft` or `Blocked`, whose prerequisite `Dependencies` are not yet `In Review`/`Done`, or that requires unapproved dependencies, DB migrations/RLS changes, or ADRs without prior human approval.
4. **Strict Context Isolation for Review:** Every completed implementation must be audited by a fresh isolated reviewer subagent with zero author conversation history ([AGENT_TOOLING.md](../../../docs/operations/AGENT_TOOLING.md)).
5. **No Repository Scratch Files:** Never create temporary Markdown/JSON comment files inside the repository working tree; write temporary files for `gh issue comment --body-file` only in the harness scratch/artifact directory outside the repository.
6. **Subagent Model Selection & Traceability:** Before spawning any implementer or reviewer subagent, select its capability tier and resolve the concrete model per [MODEL_ROUTING.md](../../../docs/operations/MODEL_ROUTING.md) (tier criteria, Mandatory Deep scopes, reviewer floor, escalation, and Rules 7–8). After every Area Implementer and Independent Reviewer delegation, verify the observed model from the subagent transcript and include the footer `[agent=... | model=... | source=VERIFIED | task=TASK-NNNN]` (or `model=unknown | source=UNAVAILABLE` when a transcript is missing/unreadable or in harnesses without transcript logs) in the handoff comment and final report (do **not** manually edit `.dev/logs/delegations.md`; generate it on demand via `scripts/agent-audit/delegation-report.mjs` per [MODEL_ROUTING.md](../../../docs/operations/MODEL_ROUTING.md)).

## Orchestration Procedure

### 1. Discover and Schedule Eligible Tasks

1. Fetch candidate Issues on GitHub:
   ```powershell
   gh issue list --label "type:task" --label "status:ready" --json number,title,labels,url,body
   ```
2. Read each corresponding canonical file `docs/delivery/tasks/TASK-NNNN-<slug>.md` and verify every item in [DEFINITION_OF_READY.md](../../../docs/delivery/DEFINITION_OF_READY.md).
3. Partition eligible tasks into execution waves:
   - **Parallel wave (max 5 concurrent subagents):** allowed **only** when tasks have no mutual `Dependencies` AND their `Files to create / modify` sets (including shared manifests/lockfiles) are completely disjoint. Because delivery stays in the local working tree (`workspace="inherit"`), never allow two concurrent subagents to touch overlapping files or run conflicting package manager commands simultaneously.
   - **Sequential wave:** required whenever task B depends on task A (`Dependencies: TASK-AAAA`) or touches overlapping files/contracts.

### 2. Mark Wave Tasks `In Progress`

Before spawning implementer subagents for a wave, update all three mirrors for each task in the wave:
1. Edit `docs/delivery/tasks/TASK-NNNN-<slug>.md`: set `- **Status:** \`In Progress\``.
2. Update GitHub Issue labels and Project v2 column:
   ```powershell
   gh issue edit <task-num> --remove-label "status:ready,status:draft,status:blocked" --add-label "status:in-progress"
   gh project item-edit 1 --owner Alessandrop919 --url <task-issue-url> --field "Status" --value "In Progress"
   ```

### 3. Delegate Scoped Implementation & Verification (`Area Implementer`)

Spawn an isolated implementation subagent per task in the wave (`self` subagent in Antigravity, or equivalent isolated worker in other harnesses), explicitly passing the `Model` resolved from the task's capability tier (including `Mandatory Deep` scopes) per [MODEL_ROUTING.md](../../../docs/operations/MODEL_ROUTING.md) — never omit `Model` to fall back silently to `inherit` — with a self-contained prompt containing:
- Exact path to `docs/delivery/tasks/TASK-NNNN-<slug>.md`, root [AGENTS.md](../../../AGENTS.md), any area `AGENTS.md` ([apps/mobile/AGENTS.md](../../../apps/mobile/AGENTS.md), [apps/api/AGENTS.md](../../../apps/api/AGENTS.md), [supabase/AGENTS.md](../../../supabase/AGENTS.md)), and relevant EGM `README.md` contracts. Point to design or story documents by the heading or line range cited in the task's `File Scope`, and tell the subagent to read only that section, not the whole file.
- Strict instruction to:
  1. Edit **only** the files authorized in `File Scope` (and update impacted EGM `README.md` contracts if public interfaces/invariants changed within scope).
  2. Follow the minimal complete diff, systematic debugging, and `shortcut:` rules in [AGENTS.md](../../../AGENTS.md) (`Implementation, Dependencies & Testing`), stopping as `Blocked` after 2 failed fix attempts.
  3. Never modify approved docs in `docs/product/`, `docs/requirements/`, `docs/designs/`, or `docs/architecture/`, and never run `git commit` or `git push`.
  4. Run every mandatory verification check defined in the target area's `AGENTS.md` (and [packages/api-client/README.md](../../../packages/api-client/README.md) when OpenAPI changes) after the final edit without automatic package downloads.
  5. Return a structured handoff report per [AGENT_WORKFLOW.md](../../../docs/delivery/AGENT_WORKFLOW.md) (`Identifier`, `File state`, `Verified decisions & assumptions`, `Executed verifications`, `Not checked / Skipped`, `Open risks or blockers`).

**If a subagent hits a blocker** (instruction conflict, missing requirement, unapproved dependency, or schema/security gate):
- Update local task file to `Blocked`, set GitHub Issue label to `status:blocked`, set Project v2 `Status` to `Blocked`, post a blocker comment on the Issue detailing the required human decision, and halt dependent tasks.

### 4. Run Isolated Independent Review (`Independent Reviewer`)

Once the implementer subagent reports passing checks:
1. Spawn a **fresh** isolated reviewer subagent (e.g., `egm-codebase-details` / read-only `research` / fresh `self` reviewer with zero author history), explicitly passing the `Model` resolved from [MODEL_ROUTING.md](../../../docs/operations/MODEL_ROUTING.md) at a tier **at least equal to the implementer's tier** (Reviewer floor, and `Deep` for `Mandatory Deep` scopes), providing **only**:
   - Path to `docs/delivery/tasks/TASK-NNNN-<slug>.md` and parent `US-NNNN` file (if any); for design documents only the heading or line range cited by the task
   - Root and area `AGENTS.md` + [DEFINITION_OF_DONE.md](../../../docs/delivery/DEFINITION_OF_DONE.md)
   - The list of modified files / `git diff` output and observed verification results
   - On review round 2+, a compact `Decisions already made` list of findings previously rejected as proven *false positive* or *intended* (backed by code, ADR, or spec) so the fresh reviewer does not re-raise them without a new concrete case
   - Instruct the reviewer to:
     - Inspect callers of any changed signature, return value, or behavior — not only the diff.
     - When `supabase/migrations/` is touched, explicitly verify the Schema, RLS & Postgres checklist in [supabase/AGENTS.md](../../../supabase/AGENTS.md).
     - Audit in priority order: **1. Bug & boundary edge cases → 2. Security & data loss → 3. Concurrency / scale → 4. Missing test on risky logic → 5. Performance → 6. Lean / YAGNI**.
     - Follow **no case, no finding**: every finding must include a concrete failure/risk case (`file:line`), minimal fix, and impact if skipped (no style taste or vague "consider" remarks); treat valid `shortcut:` comments whose limit is not exceeded as deliberate decisions.
     - Group numbered findings (`1..N`) into **`Must fix`** (blocking), **`Should fix`** (blocking when in scope for missing risky tests or clear duplication/dead code), and **`Nice to have`** (non-blocking, surfaced in the final handoff), and end with `Not checked:` if anything relevant could not be verified.
2. If the reviewer reports **blocking findings** (`Must fix` or in-scope blocking `Should fix`):
   - Evaluate each finding objectively (*real issue*, *false positive* proven from code, or *intended* per spec/ADR); record any rejected finding in `Decisions already made`.
   - Route real blocking findings back to an implementer subagent to fix strictly within scope, re-run all area verification checks after the final edit, and re-run an isolated review until clean (max 3 iterations before escalating as `Blocked` to the user).

### 5. Synchronize Completion to `In Review` (Handoff & Human Gate)

When both technical verification and independent review pass:
1. Update `docs/delivery/tasks/TASK-NNNN-<slug>.md`:
   - Set `- **Status:** \`In Review\``
   - Check completed items under `Operational Checklist (DoR / DoD)` and record the independent review outcome.
2. Update [docs/INDEX.md](../../../docs/INDEX.md) if any permanent documents or new `README.md` contracts were added (task files are not indexed).
3. Post a structured English handoff comment on the GitHub Issue (using a temporary file in the harness scratch directory for `--body-file`) containing:
   - Summary of changes & touched files
   - Exact verification commands executed and observed outputs
   - Independent review verdict, resolved findings, and any non-blocking `Nice to have` items
   - `Not checked / Skipped` summary (1–2 lines, or `none`)
   - Note that changes are verified locally on branch `<branch-name>` awaiting final Human Gate (`commit` / `push` / PR).
4. Move the GitHub Issue and Project v2 item to `In Review`:
   ```powershell
   gh issue edit <task-num> --remove-label "status:in-progress,status:ready" --add-label "status:in-review"
   gh project item-edit 1 --owner Alessandrop919 --url <task-issue-url> --field "Status" --value "In Review"
   ```
5. If all tasks of a parent `US-NNNN` are now `In Review`, also move the parent Story Issue and its Project v2 card to `In Review` (and update `- **Status:** \`In Review\`` in the local `docs/requirements/user-stories/US-NNNN-*.md` file once approved for status sync).

### 6. Final Report & Closure Gate

1. Run `git status --short --branch` to confirm no untracked scratch artifacts exist and only expected files were touched.
2. Present a concise report to the user with links to modified local files, GitHub Issues, and the Project board (`https://github.com/users/Alessandrop919/projects/1`).
3. Wait for explicit user instruction before committing, pushing, opening a PR, or transitioning tasks/issues to `Done` (`status:done`, `gh project item-edit ... --value "Done"`, `gh issue close`). Once a task (or its parent `US-NNNN`) is marked `Done` upon human confirmation, archive the completed task files via `git mv` into `docs/delivery/tasks/archive/US-NNNN/` (or `archive/misc/` for standalone tasks without a parent story), update non-sibling relative links inside each moved `TASK-NNNN-*.md` file for the two extra directory levels (`../` -> `../../../`, `../../` -> `../../../../`, `../../../` -> `../../../../../`), and update the `Derived Tasks` links in `docs/requirements/user-stories/US-NNNN-*.md` to point to the archived paths.
