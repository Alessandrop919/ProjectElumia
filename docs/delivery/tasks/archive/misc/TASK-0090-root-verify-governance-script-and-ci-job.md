# TASK-0090: Root: Deterministic Governance Validator (`verify-governance.mjs`) & PR CI `governance` Job

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0090`
- **Tracking Issue:** `#132`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `TASK-0087`
- **Size estimate:** `3 files / ~190 lines`

## Technical Objective

Prevent future documentation drift, broken Markdown links, SSOT-breaking files, and oversized task specs deterministically on every Pull Request (multi-harness audit, `2026-12-19`; `.github/workflows/ci.yml` change approved by the user on `2026-12-19` — **Mandatory Deep** review scope):

1. **New `scripts/verify-governance.mjs` (+ `scripts/verify-governance.test.mjs`, Node built-ins only, runs in <2s):**
   - **Forbidden files check:** fail if any tracked or untracked workspace file (ignoring `node_modules/`, `.git/`) matches `CLAUDE.md`, `CLAUDE.local.md`, `.claude/CLAUDE.md`, `package-lock.json`, or `yarn.lock`.
   - **`docs/INDEX.md` completeness check:** fail if any permanent `.md` file under `docs/` (excluding `docs/delivery/tasks/**`) or any tracked `**/README.md` is not linked in `docs/INDEX.md`.
   - **Relative Markdown link check:** parse links outside fenced code blocks across `AGENTS.md`, `**/AGENTS.md`, `docs/**/*.md` (resolving `docs/templates/*.md` from their declared destination folders per their leading HTML comment!), `.agents/**/*.md`, `.claude/**/*.md`, and tracked `**/README.md`, and fail on any target path (stripping `#anchor`) that does not exist on disk.
   - **Active task DoR size & metadata check:** for every `docs/delivery/tasks/TASK-*.md` (top-level active tasks only, not `archive/`), verify required `task-sync` headers (`ID`, `Tracking Issue`, `Status`, `Area / Workspace`, `Size estimate`) and verify `Size estimate` (`<N> files / ~<M> lines`) satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) item `11` (`N <= 5`, `M <= 300`).
   - **Wrapper description parity check:** verify `.claude/skills/<name>/SKILL.md` frontmatter `description` matches `.agents/skills/<name>/SKILL.md`.
2. **Wire into `.github/workflows/ci.yml` and register in `docs/INDEX.md`:**
   - In `.github/workflows/ci.yml`, add a `governance` output in `changes` (matching `ci.yml`, `AGENTS.md`, `**/AGENTS.md`, `**/README.md`, `docs/`, `.agents/`, `.claude/`, `.githooks/`, `.github/`, `scripts/`, `CLAUDE*`, `package-lock.json`, `yarn.lock`) and a fast `governance` job (`ubuntu-latest`, `timeout-minutes: 5`, `persist-credentials: false`, SHA-pinned `checkout` + `setup-node` matching `scripts` job, zero secrets) running `node scripts/verify-governance.mjs`.
   - Register `scripts/verify-governance.mjs` in `docs/INDEX.md`.

## File Scope

- **Files to read before starting:** `.github/workflows/ci.yml`, `docs/INDEX.md`, `docs/delivery/DEFINITION_OF_READY.md` (lines 20–29), `scripts/task-sync.mjs` (lines 50–65 for `mapOutsideFences` pattern)
- **Files to create / modify:**
  - Create `scripts/verify-governance.mjs`
  - Create `scripts/verify-governance.test.mjs`
  - Modify `.github/workflows/ci.yml`
  - Modify `docs/INDEX.md`
- **Files NOT to touch:** `.github/workflows/post-merge-sweep.yml`, `scripts/task-sync.mjs`

## Execution Plan

1. Write unit tests in `scripts/verify-governance.test.mjs` using temporary fixture directories covering: missing `docs/INDEX.md` entry, broken relative Markdown link (ignoring links inside fenced code blocks), template link resolution from destination directory, forbidden `CLAUDE.md` / `package-lock.json`, over-limit active task (`6 files / ~200 lines` and `3 files / ~350 lines`), mismatched `.claude/skills/` wrapper `description`, and a clean passing fixture.
2. Implement `scripts/verify-governance.mjs` exporting pure check functions + CLI entrypoint (`exit 1` with clear `file:line` diagnostics on violations, `exit 0` when clean).
3. Register `scripts/verify-governance.mjs` in `docs/INDEX.md` and run `node scripts/verify-governance.mjs` against the live repository to confirm zero violations.
4. Add the `governance` filter and job to `.github/workflows/ci.yml` using existing SHA-pinned actions and `permissions: contents: read`.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/`; `node scripts/verify-governance.mjs`.
- **Expected verification outcomes:** all tests in `scripts/` (including `verify-governance.test.mjs`, which is automatically picked up by CI's `node --test scripts/`) pass; `node scripts/verify-governance.mjs` exits `0` on the repository; `ci.yml` uses SHA-pinned actions, `persist-credentials: false`, and zero secrets.

## Security and Data Impact

- **Data / Auth / Storage:** none. Mandatory Deep scope (`.github/workflows/ci.yml`): keeps `permissions: contents: read`, `pull_request` trigger only (never `pull_request_target`), `persist-credentials: false`, SHA-pinned actions, and zero secrets (approved `2026-12-19`).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** active legacy tasks still sitting unarchived in `docs/delivery/tasks/` (`TASK-0022`..`TASK-0029`, `TASK-0050`..`TASK-0057`) may pre-date the `Size estimate` line added in `TASK-0065` — check `Status` or require `Size estimate` only on tasks without `Status: Done` that declare `Size estimate` (or check `TASK-0029`/`TASK-0057` in the repo while testing step 3 so existing valid tasks are handled truthfully without false failures!).
- **Rollback strategy:** revert `.github/workflows/ci.yml` and `docs/INDEX.md`, and delete `scripts/verify-governance.mjs` and its test.

## Review

- [x] Independent review verdict: `PASS — Round 2 Mandatory Deep (resolved Round 1 findings: symlinked forbidden files, cross-platform link portability & casing, code-aware HTML comment stripping, boundary/edge-case tests, single-space header alignment).`
