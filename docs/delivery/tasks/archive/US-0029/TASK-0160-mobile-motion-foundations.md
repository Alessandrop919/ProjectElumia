# TASK-0160: Mobile: Motion: spring, selection timing, reduce motion

- **ID:** `TASK-0160`
- **Tracking Issue:** `#256`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0159`
- **Size estimate:** `3 files / ~120 lines`
- **Planned PR:** 2/7, into `feat/frontend-overhaul`

## Technical Objective

Motion: spring, selection timing, reduce motion. Values and behavior are those of DESIGN_SYSTEM.md Section 6.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 6, `apps/mobile/src/app/_layout.tsx`, `apps/mobile/jest.setup.ts`
- **Files to create / modify:** `apps/mobile/src/ui/motion.ts`, `apps/mobile/src/app/_layout.tsx` (gesture root), `apps/mobile/jest.setup.ts`, plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Add the spring and the two timings as shared Reanimated configurations, with one helper that follows "reduce motion".
2. Mount the gesture root in the root layout.
3. Set up Reanimated and Gesture Handler for Jest from the installed packages.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Reduce motion gives the final value at once.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Jest setup for Reanimated can affect every existing test; run the full suite.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS`, no findings.
