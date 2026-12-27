# TASK-0169: Mobile: Bottom sheet

- **ID:** `TASK-0169`
- **Tracking Issue:** `#265`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0160, TASK-0163`
- **Size estimate:** `2 files / ~260 lines`
- **Planned PR:** 4/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: bottom sheet. Values and behavior are those of DESIGN_SYSTEM.md Section 7.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7
- **Files to create / modify:** `apps/mobile/src/ui/primitives/BottomSheet.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Build the sheet with backdrop, handle, and scrolling content.
2. Close by drag past a threshold or by speed, backdrop, Android Back, or Escape, calling `onClose` once.
3. Keep the focused field above the keyboard.
4. Center it from `960px`; move focus in and return it on close.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Drag threshold, backdrop, Back, and Escape close once. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** gestures and keyboard behave differently on each platform; check Android and Web.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2). Resolved: web called a focused-field method that react-native-web does not have.
- Deviations to assess: drag closes over `120` distance or `800`/s velocity (DESIGN_SYSTEM.md gives no values); `onClose` is called at most once per opening, so later dismissals are ignored while the parent keeps `visible` true.
