# TASK-0176: Mobile: Exercise trend

- **ID:** `TASK-0176`
- **Tracking Issue:** `#272`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0160, TASK-0161, TASK-0172`
- **Size estimate:** `2 files / ~220 lines`
- **Planned PR:** 5/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: exercise trend. Values and behavior are those of DESIGN_SYSTEM.md Section 8.4.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 8.4
- **Files to create / modify:** `apps/mobile/src/ui/celestial/ExerciseTrend.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Draw the line, dots, and record stars from ready-made points; load no data.
2. Select a point by touch, drag, arrow keys, or screen reader.
3. Show the value and date above the chart.
4. Keep vertical scrolling working when a drag starts on the chart.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Point selection, adjustable by screen reader, 0 and 1 points. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** drag can block page scrolling; the gesture must be horizontal only.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings).

### Deviations to assess

- The kit screen test title list is updated, although the file is not in the declared File Scope.
- `touchAction` is set on each gesture behind `@ts-expect-error`, because the public config type leaves it out and the detector value is dropped when a gesture updates.
- The component is larger than the size estimate.
- The kit section wraps itself in a `GestureHandlerRootView`.
- On mobile web a screen reader generally cannot swipe-adjust a custom slider.
