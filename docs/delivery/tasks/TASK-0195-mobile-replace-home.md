# TASK-0195: Mobile: Replace Home

- **ID:** `TASK-0195`
- **Tracking Issue:** `#299`
- **Parent User Story:** `US-0030` (`#288`)
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0186, TASK-0187, TASK-0190, TASK-0191, TASK-0192, TASK-0193, TASK-0194`
- **Size estimate:** `4 files / ~250 lines`
- **Planned PR:** 3/3, into `feat/frontend-overhaul`

## Technical Objective

Replace the old `Home` with the First Light sections in one step, and remove the two cards only it used.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0030](../../requirements/user-stories/US-0030-first-light-home.md) all criteria, `apps/mobile/src/app/(app)/home/index.tsx`, `apps/mobile/src/features/workouts/open-history.ts`, `apps/mobile/src/features/nutrition/open-nutrition-diary.ts`
- **Files to create / modify:** `apps/mobile/src/app/(app)/home/index.tsx`, `apps/mobile/src/app/(app)/home/_layout.tsx`, `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/README.md`; remove `DailyNutritionCard.tsx` and `WeeklyAlignmentHeroCard.tsx`; adapt `home-shell.test.tsx`, `targets-and-home-card.test.tsx`, `weekly-alignment-card.test.tsx`, `history-navigation.test.tsx` (it presses `home-history-button`: point its cases to another entry into History, do not drop them)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, other screens

## Execution Plan

1. Load diary, briefing, weekly summary, and templates with `useFocusLoad`.
2. Compose header and sections in `Screen`, one or two columns.
3. Turn on the dock `sky` while `Home` is active.
4. Remove the two old cards. Keep `testID` values of elements that still exist and list the removed ones here.
5. Adapt each old test case, or remove it with a written reason.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Every criterion of the story. AC-14: signed-in screen at `390px` and desktop in `umbra` and `aphelion`, the other eight themes once, and a real phone before the merge.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the estimate leaves out the two removed files, their lines, and tests; the largest change of the story; `weekly-briefing` still uses the old look and is reached from the new `Home`.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: `pending`.
