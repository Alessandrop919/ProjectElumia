# TASK-0151: Mobile: Find and Fix the Root Cause of Jest Timeouts

- **ID:** `TASK-0151`
- **Tracking Issue:** `#231`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `3 files / ~40 lines`

## Technical Objective

Mobile tests exceed the 5 s default in CI and in some local parallel runs (7 failures in one run reported in PR 217). So far single tests were given a 20 s timeout, which leaves the cause open. Find the cause with measurements, then apply the smallest fix.

Known data: on a 12-core machine with a warm cache, 405 tests pass in ~10 s and the slowest test ("creates a hybrid workout...") takes 1.4 s. Hypotheses to test: the first test of a file pays for cold transforms or lazy module loading; too many workers for the available CPU.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/jest.config.js`, `apps/mobile/jest.setup.ts`, `.github/workflows/ci.yml` (lines 60-90), `apps/mobile/src/features/workouts/__tests__/workouts-flow.test.tsx` (the test ending near line 520)
- **Files to create / modify:** `apps/mobile/jest.config.js`, `apps/mobile/jest.setup.ts`, and only the test files proven slow
- **Files NOT to touch:** production code in `apps/mobile/src/`, `.github/workflows/**`, `package.json`, lockfiles

## Execution Plan

1. Reproduce. Compare per-test durations (`--json`) with a warm cache, with a cold cache (a new `--cacheDirectory` in the scratch directory), and with the CPU constrained; read the durations of failed CI runs with `gh run view --log`.
2. State the root cause with numbers before editing anything.
3. Apply the smallest fix in the listed files. Raising the global `testTimeout` is acceptable only if the data shows a one-off cold-start cost that cannot be moved out of the test; document it with a `shortcut:` comment.
4. Remove the two existing 20 s overrides (`workouts-flow.test.tsx`, `workouts-catalog-history.test.tsx`) if the fix makes them unnecessary.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`, plus 3 consecutive cold-cache runs.
- **Expected verification outcomes:** all tests pass in every run with no skipped or weakened assertion, and the CI `mobile` job passes; before and after durations are recorded in the handoff.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the cause may need a CI cache, a dependency upgrade, or a production change. Then stop, report the measurements, and ask the user.
- **Rollback strategy:** revert the commit.

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED — summary of resolved findings]`.
