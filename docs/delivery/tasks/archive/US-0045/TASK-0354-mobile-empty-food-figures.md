# TASK-0354: Mobile: figures for empty states and foods without a photo

- **ID:** `TASK-0354`
- **Tracking Issue:** `#503`
- **Parent User Story:** `US-0045` (`#449`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0319`, `TASK-0353`
- **Size estimate:** `4 files / ~220 lines`
- **Planned PR:** 1/3

## Technical Objective

Add figures for the main empty states and for foods without a photo (AC-2). Then stop: the user approves all the figures (AC-3).

Story: [US-0045](../../../../requirements/user-stories/US-0045-symbols-figures-dock.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/ui/primitives/EmptyState.tsx`; `apps/mobile/src/features/nutrition/FoodThumb.tsx`; `docs/designs/DESIGN_SYSTEM.md` (figure rules)
- **Files to create / modify:** `apps/mobile/src/ui/figures/EmptyFigure.tsx` (new), `apps/mobile/src/ui/primitives/EmptyState.tsx`, `apps/mobile/src/features/nutrition/FoodThumb.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `apps/mobile/src/ui/primitives/__tests__/EmptyState.test.tsx`, `apps/mobile/src/features/nutrition/__tests__/FoodThumb.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Draw Hairline figures for the default Horizon Ring (replacing the orrery per user approval), Open Logbook (empty logs/history), no workouts (barbell resting on mat), no foods (empty plate), and no meals (empty place setting).
2. Let `EmptyState` choose the figure through an optional prop.
3. Use the food figure in `FoodThumb` in place of the icon.
4. Show the user every figure of the story in the kit and wait for the approval.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover the default and each figure. The user's approval is written in the PR.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (round 2; resolved round-1 duplication by moving `circleX`/`cylinderX` into `projection.ts` + updated stale orrery copy in `KitScreen.tsx`)
