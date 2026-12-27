# TASK-0168: Mobile: Dialog

- **ID:** `TASK-0168`
- **Tracking Issue:** `#264`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0163`
- **Size estimate:** `2 files / ~170 lines`
- **Planned PR:** 4/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: dialog. Values and behavior are those of DESIGN_SYSTEM.md Section 7.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7, `apps/mobile/src/features/workouts/ConfirmModal.tsx`
- **Files to create / modify:** `apps/mobile/src/ui/primitives/Dialog.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Build title, sentence, and two actions, the safe one first.
2. Map Android Back and Escape to cancel; ignore the backdrop.
3. Move focus in on open and return it on close.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Backdrop does not close, Back means cancel. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS`, no findings.
