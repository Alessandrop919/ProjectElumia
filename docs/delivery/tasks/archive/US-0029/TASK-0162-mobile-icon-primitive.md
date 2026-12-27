# TASK-0162: Mobile: Icon set

- **ID:** `TASK-0162`
- **Tracking Issue:** `#258`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0161`
- **Size estimate:** `2 files / ~90 lines`
- **Planned PR:** 3/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: icon set. Values and behavior are those of DESIGN_SYSTEM.md Section 7.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7
- **Files to create / modify:** `apps/mobile/src/ui/primitives/Icon.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Draw the icon set as single stroked paths, typed by name.
2. Hide icons from screen readers unless a label is passed.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Decorative icons hidden from screen readers. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 1; one `Nice to have` on the `close` glyph provenance comment, fixed). Kit section checked at `390px` dark and desktop light.
