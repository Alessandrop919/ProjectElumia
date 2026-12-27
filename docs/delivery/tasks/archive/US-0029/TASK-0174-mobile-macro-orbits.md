# TASK-0174: Mobile: Macro orbits around the planet

- **ID:** `TASK-0174`
- **Tracking Issue:** `#270`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0173`
- **Size estimate:** `3 files / ~220 lines`
- **Planned PR:** 5/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: macro orbits around the planet. Values and behavior are those of DESIGN_SYSTEM.md Section 8.2.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 8.2
- **Files to create / modify:** `apps/mobile/src/ui/celestial/MacroOrbits.tsx`, `apps/mobile/src/ui/celestial/DayPlanet.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Draw the back half behind the planet and the front half before it.
2. Place the moons and progress arcs, with outline and touch areas.
3. Dim the other orbits when a macro is selected.
4. Expose each macro as a button with its value for screen readers.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Selecting and clearing a macro, over-target moon. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 3; the findings of rounds 1 and 2 are resolved).

### Deviations to assess

- The kit screen test title list is updated, although the file is not in the declared File Scope.
- A macro without a value or a positive target has no moon or progress arc; its button stays at the left end and says so.
- Dimming uses the 700ms selection timing (the preview uses 260ms).
- Moon touch targets overlap when the shares are close; a press selects the moon nearest to the press point (the preview gives it to the last drawn moon).
