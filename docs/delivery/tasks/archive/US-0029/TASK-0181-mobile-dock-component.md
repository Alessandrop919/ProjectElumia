# TASK-0181: Mobile: Dock component, bottom and left layouts

- **ID:** `TASK-0181`
- **Tracking Issue:** `#277`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0160, TASK-0162`
- **Size estimate:** `2 files / ~230 lines`
- **Planned PR:** 7/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: dock component, bottom and left layouts. Values and behavior are those of DESIGN_SYSTEM.md Section 9.1.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 9.1, `apps/mobile/src/app/(app)/_layout.tsx` (old dock)
- **Files to create / modify:** `apps/mobile/src/ui/shell/Dock.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Build the four sections and the central action from the tab bar props.
2. Add the bottom layout and the left layout from `960px`.
3. Move the light to the active section with the selection timing.
4. Keep the five existing `testID` patterns.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Active section, both layouts, center action. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the tab bar position changes between phone and desktop.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (one Should fix, label padding, resolved).
