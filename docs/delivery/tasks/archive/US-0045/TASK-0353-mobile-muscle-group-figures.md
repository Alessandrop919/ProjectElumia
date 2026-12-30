# TASK-0353: Mobile: figures of the muscle groups

- **ID:** `TASK-0353`
- **Tracking Issue:** `#502`
- **Parent User Story:** `US-0045` (`#449`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0352`
- **Size estimate:** `2 files / ~280 lines`
- **Planned PR:** 1/3

## Technical Objective

Draw one figure for each muscle group stored on exercises, as an object and never as a body (AC-2).

Story: [US-0045](../../../../requirements/user-stories/US-0045-symbols-figures-dock.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/DESIGN_SYSTEM.md` (figure rules); `apps/mobile/src/ui/figures/projection.ts`; `apps/mobile/src/features/workouts/exercise-options.ts` (groups); `docs/product/PRODUCT_BRIEF.md` Section 4 (body silhouettes)
- **Files to create / modify:** `apps/mobile/src/ui/figures/MuscleFigure.tsx` (new), `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `apps/mobile/src/ui/figures/__tests__/MuscleFigure.test.tsx` (new)
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Choose one object per group, such as a bench for the chest, and list the choices for the user.
2. Draw them with the shared projection, simple enough to read at list size.
3. Add them to the design kit with their names.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover every group, cardio included. The group name always stays beside the figure.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (round 2; resolved round-1 duplication findings by extracting shared `HairlineFigure` and `FigureGrid` + fixed pull-up bar upright seam)
