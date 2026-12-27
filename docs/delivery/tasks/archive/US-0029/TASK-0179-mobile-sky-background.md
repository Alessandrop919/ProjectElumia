# TASK-0179: Mobile: Sky background

- **ID:** `TASK-0179`
- **Tracking Issue:** `#275`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0161`
- **Size estimate:** `2 files / ~90 lines`
- **Planned PR:** 6/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: sky background. Values and behavior are those of DESIGN_SYSTEM.md Section 2.1.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 2.1
- **Files to create / modify:** `apps/mobile/src/ui/celestial/Sky.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Draw the gradient with SVG and fill the screen behind the content.
2. Add the 64 fixed stars in dark themes from a fixed seed.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** No stars in light themes, ignores touches. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 1, no findings).

### Deviations to assess

- Stars use each theme's `ink`; the preview hardcodes the umbra value.
- `Sky` also replaces the inline gradient of the `/kit` page backdrop.
