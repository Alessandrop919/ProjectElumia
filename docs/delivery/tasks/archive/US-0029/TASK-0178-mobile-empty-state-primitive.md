# TASK-0178: Mobile: Empty state with orrery figure

- **ID:** `TASK-0178`
- **Tracking Issue:** `#274`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0163`
- **Size estimate:** `2 files / ~170 lines`
- **Planned PR:** 6/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: empty state with orrery figure. Values and behavior are those of DESIGN_SYSTEM.md Section 7.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7, `.dev/docs/first-light/hairline-orrery.html` (local reference, optional)
- **Files to create / modify:** `apps/mobile/src/ui/primitives/EmptyState.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Draw the orrery as a static line figure with SVG paths, with the measures in Section 7.
2. Add title, one sentence, and one optional action.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Title, action, figure hidden from screen readers. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 1, no blocking findings).

### Deviations to assess

- The sun radius follows the preview's frame units (19), not model units.
- The figure has a fixed 270x216 size.
- Face fills use `palette.sky`, over a gradient background.
- The preview's highlighted cup and pointer interaction are left out; the action is always the primary button.
- Component and test are about 235 lines against an estimate of 170.
