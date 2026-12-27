# TASK-0180: Mobile: Logo and wordmark

- **ID:** `TASK-0180`
- **Tracking Issue:** `#276`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0161`
- **Size estimate:** `2 files / ~50 lines`
- **Planned PR:** 6/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: logo and wordmark. Values and behavior are those of DESIGN_SYSTEM.md Section 9.3.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 9.3, `apps/mobile/src/components/ElumiaLogo.tsx`
- **Files to create / modify:** `apps/mobile/src/ui/primitives/Logo.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Draw the four-point star and the wordmark.
2. Keep the `testID` option of the old logo.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Accessible name. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 1, no blocking findings).

### Deviations to assess

- Star size 26 and no wordmark letter tracking; the design gives no size.
- The wordmark size does not follow `size`; `wordmarkSize` and `accessibilityLabel` are dropped.
- The old `-mark`, `-svg` and `-cutout` test IDs are not reproduced.
