# TASK-0167: Mobile: Segmented control

- **ID:** `TASK-0167`
- **Tracking Issue:** `#263`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0160, TASK-0163`
- **Size estimate:** `2 files / ~150 lines`
- **Planned PR:** 4/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: segmented control. Values and behavior are those of DESIGN_SYSTEM.md Section 7.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7, `apps/mobile/src/components/SegmentedControl.tsx`
- **Files to create / modify:** `apps/mobile/src/ui/primitives/SegmentedControl.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Build two to four equal segments with a moving selection.
2. Support disabled options and arrow keys on Web.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Disabled option cannot be selected. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2). Resolved: the label of a pressed, unselected segment fell below 4.5:1. Deferred (nice to have): share the radio keyboard code with `ChipGroup`.
