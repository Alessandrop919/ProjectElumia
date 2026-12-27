# TASK-0188: Mobile: Icon button

- **ID:** `TASK-0188`
- **Tracking Issue:** `#292`
- **Parent User Story:** `US-0030` (`#288`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0185`
- **Size estimate:** `2 files / ~90 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Build the icon button of DESIGN_SYSTEM.md Section 7.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7, `apps/mobile/src/ui/primitives/Button.tsx`, `apps/mobile/src/ui/primitives/Icon.tsx`
- **Files to create / modify:** `apps/mobile/src/ui/primitives/IconButton.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Build a `44` circle with one `Icon` and a required accessible name.
2. Reuse the shared pressed, focused, and disabled states.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Name, role, press, disabled press ignored, and focus ring.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; one Nice to have, fixed touch area, applied).
