# TASK-0171: Mobile: Skeleton

- **ID:** `TASK-0171`
- **Tracking Issue:** `#267`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0161`
- **Size estimate:** `2 files / ~70 lines`
- **Planned PR:** 4/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: skeleton. Values and behavior are those of DESIGN_SYSTEM.md Section 7.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7
- **Files to create / modify:** `apps/mobile/src/ui/primitives/Skeleton.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Build a static shape with size and radius, hidden from screen readers.
2. Add a busy container state.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Busy state announced. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS`, no findings.
