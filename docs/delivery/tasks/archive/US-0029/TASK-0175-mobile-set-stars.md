# TASK-0175: Mobile: Set stars

- **ID:** `TASK-0175`
- **Tracking Issue:** `#271`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0160, TASK-0161, TASK-0172`
- **Size estimate:** `2 files / ~170 lines`
- **Planned PR:** 5/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: set stars. Values and behavior are those of DESIGN_SYSTEM.md Section 8.3.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 8.3
- **Files to create / modify:** `apps/mobile/src/ui/celestial/SetStars.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Draw nodes, dotted and solid lines, stars, and the current set.
2. Light a star only when its set becomes done.
3. Build the text equivalent with sets done and total.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Done count, no line between exercises, cardio sets. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no code defects; desktop comparison done and node height test added after the review).

### Deviations to assess

- The kit screen test title list is updated, although the file is not in the declared File Scope.
- The alternating vertical offset of the preview is left out.
- Sets take an optional `id`; without it, index keys are used.
- The component has no `height` prop and scales with its width at 320:72.
