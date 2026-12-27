# TASK-0202: Mobile: Replace Weekly Briefing

- **ID:** `TASK-0202`
- **Tracking Issue:** `#310`
- **Parent User Story:** `US-0031` (`#303`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0197, TASK-0198, TASK-0199, TASK-0200, TASK-0201`
- **Size estimate:** `5 files / ~250 lines`
- **Planned PR:** 2/2, into `feat/frontend-overhaul`

## Technical Objective

Replace the old briefing with the First Light sections in one step, and remove the parts only it used.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0031](../../../../requirements/user-stories/US-0031-first-light-weekly-briefing.md) all criteria, `apps/mobile/src/features/observatory/WeeklyBriefingView.tsx`, `apps/mobile/src/lib/useFocusLoad.ts`, `apps/mobile/src/ui/shell/QuickLogSheet.tsx` (`quickLogMoment`). The three sections and the sheet of `TASK-0198` to `TASK-0201` are inputs: read their props only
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

### Removed `testID` values

- `weekly-briefing-ring`, and `alignment-ring-progress` inside it (the ring is removed).
- `weekly-briefing-error-message` and `briefing-targets-error-message` (the message now carries `weekly-briefing-error`; `-retry` is kept).
- The `-code` and `-telemetry` values of the three old cards.
- `weekly-briefing-day-<date>`, `-score`, `-recovery`, `-history`, and `-diary` are kept, for the selected day only.

### Removed or changed old test cases

- `weekly-alignment-card.test.tsx` (all cases): tested only the removed `AlignmentRing`; scores and changes are covered by `ScoreSection.test.tsx`.
- `weekly-briefing.test.tsx` now renders the screen, not the view alone. Every old view case is adapted to the new texts.
- Old pillar details case: the nutrition and recovery texts are left to `PillarsSection.test.tsx`; sessions, volume, and distance stay, for the units.
- Old recovery cases "explains a missing HRV score" (HRV `45`, `null`): merged into the unscored data case, which checks the same two texts.
- Old targets cases "sends nothing" (two invalid fields at once), "saves the bounds", "flags only the invalid field", and "keeps the modal when saving fails": removed, covered one field at a time, with the exact limits, by `BriefingTargetsSheet.test.tsx`.
- Old "saves only the name and both targets": the request body is covered by `BriefingTargetsSheet.test.tsx`; the case now checks the reload of the same week and the selected day.
- `home-shell.test.tsx`: the dock sky on the briefing is now `true`.
- `profile-flow.test.tsx`: renders `BriefingTargetsSheet` in place of the old modal.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** data of one week under the dates of another; the largest change of the story. The estimate counts new lines only: removed lines, the two removed files, and tests are left out.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (1 round, no blocking findings). Nice to have not applied: the `title` role for the screen title puts `Targets` on a second line at `390px`, so `heading` stays.

AC-12 on web (2026-12-25), local test account: `390px` and desktop in `umbra` and `aphelion` with a full week, an empty week, and the open sheet; the other eight themes once with a full week at `390px`. Real phone: not tried. Images handed to the user before the merge.
