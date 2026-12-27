# TASK-0177: Mobile: Moon phase

- **ID:** `TASK-0177`
- **Tracking Issue:** `#273`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0160, TASK-0161, TASK-0172`
- **Size estimate:** `2 files / ~100 lines`
- **Planned PR:** 6/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: moon phase. Values and behavior are those of DESIGN_SYSTEM.md Section 8.5.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 8.5
- **Files to create / modify:** `apps/mobile/src/ui/celestial/MoonPhase.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Draw the phase from the shared geometry.
2. Add the today, future, and missing-score states.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Missing score is not drawn as 0. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 1, no blocking findings).

### Deviations to assess

- A day without a score has no night disc; the approved preview fills it.
- Outline color is `lineStrong`, which is below 3:1 contrast on light themes.
