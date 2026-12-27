# TASK-0165: Mobile: Stepper

- **ID:** `TASK-0165`
- **Tracking Issue:** `#261`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0162`
- **Size estimate:** `2 files / ~230 lines`
- **Planned PR:** 3/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: stepper. Values and behavior are those of DESIGN_SYSTEM.md Section 7.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7, `apps/mobile/src/features/workouts/NumericCell.tsx`, `apps/mobile/src/features/workouts/units.ts` (decimal input)
- **Files to create / modify:** `apps/mobile/src/ui/primitives/Stepper.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Build minus, editable number with unit, and plus, with `44` targets.
2. Repeat while held; stop on release, cancel, reaching a limit, and unmount.
3. Accept a comma or a point; limit the value on blur; restore the last value when the text is not a number.
4. Expose increment and decrement to screen readers.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Limits, comma input, hold repeats and stops, no extra step on release. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2). Round 1 found a stale value written back after focus and blur (fixed), no screen reader adjust on iOS (recorded as a `shortcut:`), and a write after disable (fixed). Kit section checked at `375px` dark and desktop light; hold repeat and typed limit exercised in the browser.
