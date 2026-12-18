# TASK-0073: Root: Minimal CI Workflow for Pull Requests

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0073`
- **Tracking Issue:** `#109`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Add a CI check on every Pull Request so verification no longer rests only on the agent's own report; this matters more now that agents open PRs themselves (agent setup audit, `2026-12-18`, item 3). Approved by the user on `2026-12-18` (decision D5, Human Approvals item 3), with `supabase/` checks excluded.

New `.github/workflows/ci.yml`, triggered on `pull_request` to `main`:

- **Permissions:** `contents: read` only; no secrets used; third-party actions pinned by full commit SHA with the version in a comment.
- **Jobs**, each running only the commands its area `AGENTS.md` / `README.md` mandates, with dependencies installed from the existing lockfiles (frozen):
  - `mobile`: the `apps/mobile/AGENTS.md` checks (`npx tsc --noEmit`, `npx expo lint`, `npx jest`).
  - `api`: the `apps/api/AGENTS.md` checks (`uv run ruff check`, `uv run pytest -rs`, OpenAPI `--check`).
  - `api-client`: the `packages/api-client/README.md` build and typecheck.
  - `scripts`: `node --test scripts/` (task-sync and agent-audit hooks).
- `supabase/` is excluded with a comment `shortcut: no Supabase CI (needs Docker + local stack), add when RLS regressions reach main`.
- Path filters so a job runs only when its area changes; the workflow itself counts as a change for every job.

Update `docs/operations/AGENT_TOOLING.md` Portability principle `5`: `.github/workflows/` is no longer reserved; it hosts the approved CI.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/api/AGENTS.md`, `packages/api-client/README.md` (section `Verification`), root `package.json` / `pnpm-workspace.yaml` (package manager and Node version)
- **Files to create / modify:**
  - Create `.github/workflows/ci.yml`
  - Modify `docs/operations/AGENT_TOOLING.md` (Portability `5` only)
- **Files NOT to touch:** any area source, lockfile or manifest; `.github/pull_request_template.md` (`TASK-0068`)

## Execution Plan

1. Collect the exact check commands and runtime versions from the files to read; if a mandated command needs a secret or network service, exclude it with a `shortcut:` comment and report it.
2. Write the workflow with pinned actions, read-only permissions and path filters.
3. Update `AGENT_TOOLING.md`.
4. Push the branch and observe the first CI run on its PR; fix only workflow errors, never area code.

## Verification and Test Plan

- **Commands to run:** the first CI run on the PR (`gh pr checks <n>`); locally, read the YAML back for structure.
- **Expected verification outcomes:** all four jobs green on a PR that touches every area path, or each red job traced to a real pre-existing failure and reported (not fixed here).

## Security and Data Impact

- **Data / Auth / Storage:** none. Mandatory Deep scope (`.github/workflows/`): no secrets, `contents: read`, SHA-pinned actions, `pull_request` (not `pull_request_target`).
- **Dependencies introduced:** GitHub Actions only (`actions/checkout`, `actions/setup-node`, `pnpm/action-setup`, `astral-sh/setup-uv`, or the subset needed), approved with D5; no project dependency changes.

## Risks and Rollback

- **Known risks:** pre-existing failing checks turn CI red; reported, not hidden.
- **Rollback strategy:** delete the workflow file.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start (including any human approvals required by [AGENTS.md](../../../../../AGENTS.md)).
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS — round 2; resolved: openapi.json path filter for the api job`.
