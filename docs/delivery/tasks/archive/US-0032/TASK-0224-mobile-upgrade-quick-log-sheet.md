# TASK-0224: Mobile: Upgrade QuickLogSheet with one-tap Saved Meals and Same as yesterday

- **ID:** `TASK-0224`
- **Tracking Issue:** `#335`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0204`, `TASK-0223`
- **Size estimate:** `3 files / ~240 lines`
- **Planned PR:** 5/5, into `feat/frontend-overhaul`

## Technical Objective

Upgrade `ui/shell/QuickLogSheet.tsx` to match the approved First Light quick-log food flow: `Food | Workout` `SegmentedControl`, meal slot `ChipGroup`, inline search bar (navigating or filtering) + barcode scan shortcut, `Same as yesterday's <meal>` (when yesterday's slot has entries), and one-tap Saved Meals, with a `Toast` above the dock offering `Undo`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-9, AC-12, AC-13, `apps/mobile/src/ui/shell/QuickLogSheet.tsx`, `apps/mobile/src/features/nutrition/quick-log-actions.ts`, `apps/mobile/src/ui/primitives/Toast.tsx`
- **Files to create / modify:** `apps/mobile/src/ui/shell/QuickLogSheet.tsx`, `apps/mobile/src/ui/shell/__tests__/QuickLogSheet.test.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`

## Execution Plan

1. Add `SegmentedControl` (`Food | Workout`), meal slot `ChipGroup` (defaulting to `quickLogMoment(new Date(), timeZone).slot`), search shortcut / inline search + native scan `IconButton`, and `One tap` section (`Same as yesterday's <meal>` when non-empty + Saved Meals list).
2. Wire 1-tap actions via `quick-log-actions.ts`: close sheet, show `Toast` above the dock (`"<name> added to <slot>"`) with `Undo` deleting created entry IDs, and keep `Start workout` in `Workout` mode.
3. Update `QuickLogSheet.test.tsx` and `KitScreen.tsx`; complete visual verification (AC-12) at `390px` and desktop in `umbra`, `aphelion`, and the other 8 themes before PR 5 merge.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All QuickLogSheet tests pass (slot selection, yesterday copy hidden when empty, 1-tap saved meal apply, Undo toast, workout launch, 401 silence).

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** stale data if user switches day or logs meals; load yesterday's diary and saved meals lazily each time the sheet opens with a stale-request guard.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; fixed: Home and Weekly Briefing stale after a one-tap log).

### Deviations to assess

- Files outside File Scope: `apps/mobile/README.md`.
- `Search foods` is a button that opens the lookup screen, not a text field.
- With no yesterday entries and no Saved Meals, the `One tap` section is hidden; no `EmptyState` with `Orrery` (AC-10).
- `slots?.find` guards a diary body without `slots`.
- Review fix, files outside File Scope: `lib/useFocusLoad.ts`, `app/(app)/home/index.tsx`, `features/observatory/WeeklyBriefingView.tsx`, `features/profile/__tests__/home-shell.test.tsx`.
