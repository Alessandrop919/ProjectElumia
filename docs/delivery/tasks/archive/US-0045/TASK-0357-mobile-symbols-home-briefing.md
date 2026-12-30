# TASK-0357: Mobile: symbols in Home and Weekly Briefing

- **ID:** `TASK-0357`
- **Tracking Issue:** `#506`
- **Parent User Story:** `US-0045` (`#449`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0349`, `TASK-0351`, `TASK-0354`
- **Size estimate:** `4 files / ~180 lines`
- **Planned PR:** 2/3

## Technical Objective

Use figures and icons on `Home` and in the pillars of the Weekly Briefing (AC-4, AC-5).

Story: [US-0045](../../../../requirements/user-stories/US-0045-symbols-figures-dock.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/DESIGN_SYSTEM.md` (rules of `TASK-0350`)
- **Files to create / modify:** `apps/mobile/src/features/home/MealsSection.tsx`, `apps/mobile/src/features/home/WorkoutSection.tsx`, `apps/mobile/src/features/home/WeekSection.tsx`, `apps/mobile/src/features/observatory/PillarsSection.tsx`; tests `apps/mobile/src/features/home/__tests__/MealsSection.test.tsx`, `apps/mobile/src/features/home/__tests__/WorkoutSection.test.tsx`, `apps/mobile/src/features/home/__tests__/WeekSection.test.tsx`, `apps/mobile/src/features/observatory/__tests__/PillarsSection.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. List the texts to remove and what replaces each one, in the PR.
2. Use the same meal figures and metric icons as Nutrition and Workouts.
3. Give each pillar one icon. The formula and scores stay text.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests keep every accessible name and value. Screens compared before and after at `390px` and desktop, in `umbra` and `aphelion`.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings; the 1 `Nice to have` on out-of-scope muscle pills was resolved by removing them)
