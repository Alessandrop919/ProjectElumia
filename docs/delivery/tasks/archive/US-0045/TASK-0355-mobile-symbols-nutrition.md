# TASK-0355: Mobile: symbols in Nutrition

- **ID:** `TASK-0355`
- **Tracking Issue:** `#504`
- **Parent User Story:** `US-0045` (`#449`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0325`, `TASK-0351`, `TASK-0354`
- **Size estimate:** `4 files / ~200 lines`
- **Planned PR:** 2/3

## Technical Objective

Use meal figures and icons in place of redundant text in the diary, meal page, and Saved Meals (AC-4, AC-5).

Story: [US-0045](../../../../requirements/user-stories/US-0045-symbols-figures-dock.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/DESIGN_SYSTEM.md` (rules of `TASK-0350`)
- **Files to create / modify:** `apps/mobile/src/features/nutrition/DiaryView.tsx`, `apps/mobile/src/features/nutrition/MealView.tsx`, `apps/mobile/src/features/nutrition/MealEntryRow.tsx`, `apps/mobile/src/features/nutrition/SavedMealsView.tsx`; tests `apps/mobile/src/features/nutrition/__tests__/DiaryView.test.tsx`, `apps/mobile/src/features/nutrition/__tests__/MealView.test.tsx`, `apps/mobile/src/features/nutrition/__tests__/MealEntryRow.test.tsx`, `apps/mobile/src/features/nutrition/__tests__/SavedMealsView.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. List the texts to remove and what replaces each one, in the PR.
2. Put the meal figure in the diary rows and at the top of the meal page.
3. Turn the source and macro texts of a food into icons with a name.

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

- [x] Independent review verdict: `PASS` (Round 2; Round 1 had 1 `Should fix` on macro wrapping and 2 `Nice to have`, all resolved)
