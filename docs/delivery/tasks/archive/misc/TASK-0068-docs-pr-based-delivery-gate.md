# TASK-0068: Docs: PR-based Delivery Gate and Deduplicated Lifecycle Phases 4–7

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0068`
- **Tracking Issue:** `#105`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Let the orchestrating agent commit, push and open Pull Requests on its own during task execution, while merge stays human, and remove the lifecycle text that repeats [AGENTS.md](../../../../../AGENTS.md) and the runner skill (agent setup audit, `2026-12-18`, items 2, 7, 8, 15).

**Approved decisions (user, `2026-12-18`):**

- **D1 — Autonomy scope:** only the orchestrating agent (never implementer or reviewer subagents) may, without asking: create a working branch (`feat/`, `fix/`, `docs/`, `chore/`) from an up-to-date `origin/main`; commit once per task after its independent review passes and it is synced to `In Review`; push the working branch without force; open a draft Pull Request and mark it ready when its batch is complete. Still human-only: merging, pushing to `main`/`master`, force-push, `--no-verify`, history rewriting (`rebase`, `reset --hard`), branch deletion. `Done` is set after merge (by `task-sync sweep`, `TASK-0066`).
- **D2 — PR granularity:** one Pull Request per User Story; tasks without a User Story are grouped at most 4 per Pull Request.

**Changes:**

1. `AGENTS.md`: rewrite Human Approvals item `5` and the `Branch/PR workflow` prohibition bullet to match D1–D2 in at most 4 lines total; keep the `main` protection and `--no-verify` prohibition.
2. `docs/delivery/AGENT_WORKFLOW.md`: `Final Authority` keeps merge, not commit/push, with the human; Phase 4 items 1–2 and Phase 5 item 1 become one-line pointers to `AGENTS.md` and the area `AGENTS.md` (no per-area command lists); Phase 7 describes the PR flow (commit per task, push, draft PR, ready when batch complete, human merge, post-merge `Done`); mark `Verification / QA Agent` and `Orchestrator` as logical roles that need no dedicated agent.
3. `docs/delivery/DEFINITION_OF_DONE.md` item `9`: Git state verified, and Git mutations limited to those allowed by `AGENTS.md`.
4. `.github/pull_request_template.md`: add a `Closes #N` line per task Issue under `Related Tracking`, and a `Tasks` list (`TASK-NNNN` — review verdict).

## File Scope

- **Files to read before starting:** the four files below; `.githooks/pre-commit` and `.githooks/pre-push` (the `main` protection being referenced)
- **Files to create / modify:**
  - Modify `AGENTS.md`
  - Modify `docs/delivery/AGENT_WORKFLOW.md`
  - Modify `docs/delivery/DEFINITION_OF_DONE.md`
  - Modify `.github/pull_request_template.md`
- **Files NOT to touch:** `.claude/settings.json` (its `ask` rules for `git commit`, `git push`, `gh pr create` and `git switch -c` are changed by the user, not by agents — decision D3), `.agents/skills/**` (`TASK-0069`, `TASK-0070`), `.githooks/**`

## Execution Plan

1. Edit `AGENTS.md` items per D1–D2; keep it harness-neutral and short.
2. Rewrite `AGENT_WORKFLOW.md` `Final Authority`, Phases 4, 5 and 7, and the role table notes.
3. Update DoD item `9` and the PR template.
4. Grep the repo for remaining statements that agents never commit/push/open PRs (`rg -n "commit|push|pr create" docs AGENTS.md .github`) and list any outside this scope in the handoff for `TASK-0069`/`TASK-0070`.

## Verification and Test Plan

- **Commands to run:** no test suite applies; link check with `Test-Path` on every changed relative link; the grep in step 4.
- **Expected verification outcomes:** no remaining contradiction between `AGENTS.md`, `AGENT_WORKFLOW.md` and DoD on who may commit/push/open PRs; merge stays human everywhere.

## Security and Data Impact

- **Data / Auth / Storage:** none. Governance change: the agent gains commit/push/PR rights on working branches only; `main` stays protected by `.githooks` and merge stays human. Reviewer tier `Deep` because an approval gate changes.
- **Dependencies introduced:** none.

## Risks and Rollback

- **Known risks:** until the user edits the `ask` rules (D3), each commit/push/PR still prompts; the flow works, only less automatically.
- **Rollback strategy:** revert the four files.

## Operational Checklist (DoR / DoD)

- [ ] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [ ] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS (Deep, round 2) — round 1 Must fix (push limited to working branch) and Should fix (In Review sync condition, Final Authority scope, post-merge order) resolved`.
