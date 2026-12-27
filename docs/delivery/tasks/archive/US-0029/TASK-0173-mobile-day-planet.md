# TASK-0173: Mobile: Day planet

- **ID:** `TASK-0173`
- **Tracking Issue:** `#269`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0160, TASK-0161, TASK-0172`
- **Size estimate:** `2 files / ~230 lines`
- **Planned PR:** 5/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: day planet. Values and behavior are those of DESIGN_SYSTEM.md Section 8.1.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 8.1
- **Files to create / modify:** `apps/mobile/src/ui/celestial/DayPlanet.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Draw the dark side, grid, lit side with soft edge, and halo.
2. Animate the share with the spring.
3. Show the ring once when the share crosses 90% upwards, never on first render.
4. Build the text equivalent, including no target and over target.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Text equivalent, ring shown once at 90%. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** frame rate on real phones is not measured in this task.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no findings; the deviations below were accepted).

### Deviations to assess

- The kit screen test title list is updated, although the file is not in the declared File Scope.
- The soft edge draws thin `night0` crescents inside the lit edge (the preview draws lit bands over lit).
- The spring value goes through React state, so the SVG re-renders on each frame (`shortcut:` in code).
