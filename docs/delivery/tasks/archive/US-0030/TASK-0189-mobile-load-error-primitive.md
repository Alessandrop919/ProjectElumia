# TASK-0189: Mobile: Load error

- **ID:** `TASK-0189`
- **Tracking Issue:** `#293`
- **Parent User Story:** `US-0030` (`#288`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0185`
- **Size estimate:** `2 files / ~60 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Build the load error of DESIGN_SYSTEM.md Section 7.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7, `apps/mobile/src/ui/primitives/Button.tsx`
- **Files to create / modify:** `apps/mobile/src/ui/primitives/LoadError.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Show the message in `ink` with a `Try again` secondary button.
2. Announce the message politely on iOS, Android, and Web.
3. Derive the button `testID` as `<testID>-retry`, as the old banner does.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Message announced, retry called once per press, `testID` values.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; one Must fix, live region dropped on Android without a `testID`, resolved).
