# TASK-0163: Mobile: Button

- **ID:** `TASK-0163`
- **Tracking Issue:** `#259`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0160, TASK-0162`
- **Size estimate:** `2 files / ~170 lines`
- **Planned PR:** 3/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: button. Values and behavior are those of DESIGN_SYSTEM.md Section 7.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7, `apps/mobile/src/components/Button.tsx` (props to stay familiar)
- **Files to create / modify:** `apps/mobile/src/ui/primitives/Button.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Build the four variants and three sizes.
2. Add pressed, focused, disabled, and loading states. Loading keeps the width.
3. Keep the touch area at `44` for the small size.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Loading and disabled ignore presses. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 1; one `Nice to have`, a missing test for loading while held, added). Kit section checked at `390px` dark and desktop light, keyboard focus ring included.

Added beyond the File Scope: `apps/mobile/src/ui/primitives/states.ts` (focus and disabled states shared by all primitives).
