# TASK-0164: Mobile: Text field

- **ID:** `TASK-0164`
- **Tracking Issue:** `#260`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0162`
- **Size estimate:** `2 files / ~190 lines`
- **Planned PR:** 3/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: text field. Values and behavior are those of DESIGN_SYSTEM.md Section 7.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7, `apps/mobile/src/components/FormField.tsx`
- **Files to create / modify:** `apps/mobile/src/ui/primitives/TextField.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Build label, input, hint, and optional clear button.
2. Add the error state, linked to the field for screen readers.
3. Pass through keyboard, autofill, and secure entry options.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Error linked to the field, clear button. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 1, no findings). Kit section checked at `375px` dark and desktop light; clear button and focus ring exercised.
