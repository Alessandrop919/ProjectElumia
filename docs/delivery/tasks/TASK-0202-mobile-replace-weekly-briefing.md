# TASK-0202: Mobile: Replace Weekly Briefing

- **ID:** `TASK-0202`
- **Tracking Issue:** `#310`
- **Parent User Story:** `US-0031` (`#303`)
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0197, TASK-0198, TASK-0199, TASK-0200, TASK-0201`
- **Size estimate:** `5 files / ~250 lines`
- **Planned PR:** 2/2, into `feat/frontend-overhaul`

## Technical Objective

Replace the old briefing with the First Light sections in one step, and remove the parts only it used.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0031](../../requirements/user-stories/US-0031-first-light-weekly-briefing.md) all criteria, `apps/mobile/src/features/observatory/WeeklyBriefingView.tsx`, `apps/mobile/src/lib/useFocusLoad.ts`, `apps/mobile/src/ui/shell/QuickLogSheet.tsx` (`quickLogMoment`). The three sections and the sheet of `TASK-0198` to `TASK-0201` are inputs: read their props only
- **Files to create / modify:** `apps/mobile/src/app/(app)/home/weekly-briefing.tsx`, `apps/mobile/src/features/observatory/WeeklyBriefingView.tsx`, `apps/mobile/src/app/(app)/home/_layout.tsx`, `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/README.md`; remove `BriefingTargetsModal.tsx` and `AlignmentRing.tsx`; adapt `weekly-briefing.test.tsx`, `weekly-alignment-card.test.tsx`, `home-shell.test.tsx`, `profile-flow.test.tsx`
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, other screens

## Execution Plan

1. Compose header, week navigation, sections, and sheet in `Screen`, one or two columns.
2. Load with `useFocusLoad`, mounting the part that loads again for each week (`key`): the hook keeps the last data when its request changes, which would show one week under the dates of another. After saving targets, reload the same week with `retry`, which keeps the data and the selected day.
3. Turn on the dock `sky` and the sky background for the whole `home` stack.
4. Remove the old parts. Keep `testID` values of elements that still exist and list the removed ones here.
5. Adapt each old test case, or remove it with a written reason.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Every criterion of the story. Fast week changes, an error on the second week, reload on focus and after saving targets on the same week. AC-12: images at `390px` and desktop, sent to the user before the merge.

## Test and `testID` Notes

- `weekly-briefing-day-<date>` is now the moon of a day. `-score`, `-recovery`, `-history`, and `-diary` exist for the selected day only.
- Expected to go with their element: `weekly-briefing-ring`, the `-error-message` values, and the `-code` and `-telemetry` values of the old cards.
- `weekly-alignment-card.test.tsx` tests only `AlignmentRing` and goes with it; scores `0`, `100`, and missing are covered by `ScoreSection`.
- `home-shell.test.tsx`: the case that expects no dock sky on the briefing now expects it. `profile-flow.test.tsx`: one case renders the old modal and now renders the sheet.
- `history-navigation.test.tsx`: no change expected; its only day is the last one, so it is selected.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** data of one week under the dates of another; the largest change of the story. The estimate counts new lines only: removed lines, the two removed files, and tests are left out.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: `pending`.
