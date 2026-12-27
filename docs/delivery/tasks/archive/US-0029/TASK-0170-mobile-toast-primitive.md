# TASK-0170: Mobile: Toast

- **ID:** `TASK-0170`
- **Tracking Issue:** `#266`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0163`
- **Size estimate:** `3 files / ~200 lines`
- **Planned PR:** 4/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: toast. Values and behavior are those of DESIGN_SYSTEM.md Section 7.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7, `apps/mobile/src/app/_layout.tsx`
- **Files to create / modify:** `apps/mobile/src/ui/primitives/Toast.tsx`, `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Add a provider and a hook that show one toast at a time for `4s`.
2. Keep it while focused; announce it politely.
3. Let the caller pass one action, which runs once and closes the toast.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** New toast replaces the old one, `Undo` runs once. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS`. Nice to have: announce the action label on iOS; check on a device that screen reader focus holds the toast.
