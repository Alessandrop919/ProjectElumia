# TASK-0087: Docs: Sync `docs/INDEX.md` Drift & Remove Stale Story/Version Lists from Root Blueprints

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0087`
- **Tracking Issue:** `#129`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `TASK-0078, TASK-0080, TASK-0081, TASK-0084`
- **Size estimate:** `3 files / ~90 lines`

## Technical Objective

Eliminate current documentation drift in `docs/INDEX.md` and remove high-churn User Story enumerations and hardcoded SDK versions from the root and `apps/` EGM blueprints so they stop drifting after every vertical slice (multi-harness audit, `2026-12-19`):

1. **Repair and update `docs/INDEX.md`:**
   - Add missing permanent design document: `US-0005 Workout Templates Design` (`docs/designs/features/us-0005-workout-templates.md`).
   - Add missing permanent operations/automation entries:
     - `EGM Plugin Reference` (`docs/operations/EGM_REFERENCE.md`, from `TASK-0084`)
     - `Task Sync & Archive CLI` (`scripts/task-sync.mjs`)
     - `Agent Require Model & Effort Hook` (`scripts/agent-audit/hook-agent-require-model.mjs`)
     - `Implementer Scope & Git Guard Hook` (`scripts/agent-audit/hook-implementer-scope-guard.mjs`, from `TASK-0080`)
     - `Antigravity Hooks Config` (`.agents/hooks.json`) and `Antigravity Safety Guard Hook` (`scripts/agent-audit/hook-antigravity-guard.mjs`, from `TASK-0081`)
     - `GitHub Actions Workflows` (`.github/workflows/ci.yml` and `.github/workflows/post-merge-sweep.yml`)
   - Update the descriptions of `hook-stop-report.mjs` and `hook-pre-invoke-subagent.mjs` from "Inactive ... (proposal)" to active Antigravity hook helpers, and ensure `.claude/rules/` entry reflects `api-client.md` (`TASK-0078`).
2. **Slim and future-proof `README.md` (root blueprint) and `apps/README.md`:**
   - In `README.md`, replace the incomplete `US-0001..US-0005` story list (which currently omits `US-0014` and `US-0019`) with a concise architectural overview pointing to `docs/product/PRODUCT_BRIEF.md` and `docs/INDEX.md` for active slices, and update the `Subdirectories & System Boundaries` summaries (`apps/api`, `apps/mobile`, `supabase`, `.claude`, `.agents`, `.github/workflows`, `scripts`) so they accurately reflect the current monorepo including health data archive capabilities without enumerating every endpoint.
   - In `apps/README.md`, remove hardcoded `Expo SDK 58, React Native 0.88` version numbers (deferring exact versions to `apps/mobile/package.json`) and remove the stale `US-0004`-only slice list.

## File Scope

- **Files to read before starting:** `docs/INDEX.md`, `README.md`, `apps/README.md`
- **Files to create / modify:**
  - Modify `docs/INDEX.md`
  - Modify `README.md`
  - Modify `apps/README.md`
- **Files NOT to touch:** `apps/api/**` (`TASK-0088`), `apps/mobile/**` (`TASK-0089`), `supabase/README.md`, `packages/api-client/README.md`

## Execution Plan

1. Audit all permanent files under `docs/` (excluding `docs/delivery/tasks/**`), `**/README.md`, `.agents/`, `.claude/`, `.github/workflows/`, and `scripts/` against `docs/INDEX.md` and add/update every missing or stale row.
2. Update `README.md` and `apps/README.md` per objective item 2, keeping all verified `Local Interface & Invariants`, `Global Invariants`, `Global Side Effects`, `Fresh-Clone Setup`, and `Verification Commands` truthful.
3. Run a deterministic check confirming every relative link in `docs/INDEX.md`, `README.md`, and `apps/README.md` exists on disk.

## Verification and Test Plan

- **Commands to run:** Node one-liner verifying every `[...](relative/path)` link in `docs/INDEX.md`, `README.md`, and `apps/README.md` resolves on disk, and checking that every file in `docs/{product,requirements/user-stories,designs,designs/features,architecture/adr,delivery,operations,operations/harness,templates}/*.md` appears in `docs/INDEX.md`.
- **Expected verification outcomes:** 100% of permanent `docs/` files and `README.md` contracts are indexed in `docs/INDEX.md`; zero broken relative links; zero hardcoded stale SDK versions in `apps/README.md`.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** removing a valid human operational note from `README.md` (`Fresh-Clone Prerequisites` steps 1–6) — keep `Fresh-Clone Setup & System Verification` intact.
- **Rollback strategy:** revert `docs/INDEX.md`, `README.md`, and `apps/README.md`.

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED — summary of resolved findings]`.
