# TASK-0195: Mobile: Replace Home

- **ID:** `TASK-0195`
- **Tracking Issue:** `#299`
- **Parent User Story:** `US-0030` (`#288`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0186, TASK-0187, TASK-0190, TASK-0191, TASK-0192, TASK-0193, TASK-0194`
- **Size estimate:** `4 files / ~250 lines`
- **Planned PR:** 3/3, into `feat/frontend-overhaul`

## Technical Objective

Replace the old `Home` with the First Light sections in one step, and remove the two cards only it used.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0030](../../../../requirements/user-stories/US-0030-first-light-home.md) all criteria, `apps/mobile/src/app/(app)/home/index.tsx`, `apps/mobile/src/features/workouts/open-history.ts`, `apps/mobile/src/features/nutrition/open-nutrition-diary.ts`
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

Removed `testID` values:

- Header: `home-greeting`, `home-email`, `home-preferences-line`.
- Alignment: `home-alignment-{ring,status-tag,train,fuel,recov,formula,targets}` and `home-alignment-{train,fuel,recov}-bar`.
- Nutrition: `home-log-food-button` (now `home-meals-add-<slot>`), `home-nutrition-{kcal,kcal-tag,targets-tag,entries-tag}`, `home-nutrition-{kcal,protein,carbs,fat}-{target,bar,track}`.
- Weekly: `home-history-button`, `home-weekly-status-tag`.
- The `-code`, `-telemetry`, `-text`, and `-dot` IDs of the old cards and tags.

Removed test cases, with the reason:

- `home-shell.test.tsx`: greeting, preferences line, live theme name, and the UTC/Metric fallback (removed from Home by US-0030). The other Home cases are rewritten for the new sections.
- `targets-and-home-card.test.tsx`: the four `DailyNutritionCard` cases (card removed). Values and colors are covered by `DaySection.test.tsx`; navigation, error, `401`, and refocus moved to `home-shell.test.tsx`.
- `weekly-alignment-card.test.tsx`: the `WeeklyAlignmentHeroCard` cases (card removed). Pillars, formula, and targets stay covered by `weekly-briefing.test.tsx`; the rest by `WeekSection.test.tsx` and `home-shell.test.tsx`. `AlignmentRing` cases are unchanged.
- `history-navigation.test.tsx`: no case dropped; they enter History from the Weekly Briefing day link.

Deviations to assess: `DaySection.tsx` (outside File Scope) narrows its data type so both diary sections share one request; a failed diary request shows its error in both of those sections; the header sits in the main column, so on desktop the avatar is not at the right edge of the whole layout as in the preview; the header date is the section's heading; the home Stack sets the sky color for `index` only; the dock `sky` is off on the Weekly Briefing.

- [x] Independent review verdict: `PASS` (round 2; missing date rollover test resolved).

AC-14 on web (2026-12-25): `390x844` in `umbra` and `aphelion`, `1280x800` in `umbra` and `aphelion`, and the other eight themes once at `390x844`. Real phone: tried by the user (2026-12-25). Planet frame rate: not recorded, skipped at the user's request.
