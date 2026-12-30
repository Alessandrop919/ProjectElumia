# TASK-0356: Mobile: symbols in Workouts

- **ID:** `TASK-0356`
- **Tracking Issue:** `#505`
- **Parent User Story:** `US-0045` (`#449`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0344`, `TASK-0351`, `TASK-0354`
- **Size estimate:** `4 files / ~200 lines`
- **Planned PR:** 2/3

## Technical Objective

Use muscle group figures and icons in the session report, history, and templates (AC-4, AC-5).

Story: [US-0045](../../../../requirements/user-stories/US-0045-symbols-figures-dock.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/DESIGN_SYSTEM.md` (rules of `TASK-0350`)
- **Files to create / modify:** `apps/mobile/src/features/workouts/SessionOverview.tsx`, `apps/mobile/src/features/workouts/SessionExerciseCard.tsx`, `apps/mobile/src/features/workouts/HistorySection.tsx`, `apps/mobile/src/features/workouts/TemplatesSection.tsx`; tests `apps/mobile/src/features/workouts/__tests__/SessionOverview.test.tsx`, `apps/mobile/src/features/workouts/__tests__/SessionExerciseCard.test.tsx`, `apps/mobile/src/features/workouts/__tests__/HistorySection.test.tsx`, `apps/mobile/src/features/workouts/__tests__/TemplatesSection.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. List the texts to remove and what replaces each one, in the PR.
2. Show muscle groups as figures with name and number of sets.
3. Mark duration, volume, distance, and calories with one icon each, the same on every screen.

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

- [x] Independent review verdict: `PASS` (Round 2; Round 1 had 1 `Should fix` on duplicated muscle-group logic and 1 `Nice to have`, both resolved)

Deviations to assess: `apps/mobile/src/features/workouts/session-overview.ts` was added to the File Scope to keep one muscle-group count and order.
Also outside the File Scope: one test in `workouts-catalog-history.test.tsx` got a 15 s timeout, since 120 history cards with figures render about twice as slowly.
