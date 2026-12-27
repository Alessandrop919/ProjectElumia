# TASK-0219: Mobile: First Light DiaryView

- **ID:** `TASK-0219`
- **Tracking Issue:** `#330`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0218`
- **Size estimate:** `2 files / ~290 lines`
- **Planned PR:** 4/5, into `feat/frontend-overhaul`

## Technical Objective

Build the First Light `DiaryView` (`features/nutrition/DiaryView.tsx`) with date navigator + `Jump to today`, `DayPlanet` + main calorie/macro hero + selectable macro row (and dark planet + `Set targets` when unconfigured), four meal slots with entries, `+` (`IconButton`), `Apply meal`, `Save as meal`, `EditDiaryEntrySheet`, `Skeleton`, and `LoadError`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-2, AC-3, AC-10, AC-11, `apps/mobile/src/features/nutrition/DiaryPanel.tsx`, `apps/mobile/src/features/home/DaySection.tsx`, `apps/mobile/src/features/nutrition/EditDiaryEntrySheet.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/DiaryView.tsx`, `apps/mobile/src/features/nutrition/__tests__/DiaryView.test.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files NOT to touch:** `apps/mobile/src/features/nutrition/DiaryPanel.tsx`, `apps/mobile/src/app/(app)/nutrition/index.tsx`, `apps/mobile/src/components/**`

## Execution Plan

1. Implement `DiaryView` splitting hero (`dayNav` + `DayPlanet` + hero number + selectable macro row) and meal slots so `nutrition/index.tsx` can place them in 2 columns (`1.35 : 1`) from `960px` via `Screen`'s `side` prop.
2. Preserve `useFocusEffect` reload, stale-request guard, `401` silence, `initialDate` sync, `onDateChange`, `onApplyMeal`, and `diary-*` `testID`s (plain `Custom` / `Open Food Facts` source labels).
3. Add to `KitScreen.tsx` and write unit tests covering configured & unconfigured targets, date stepping, Jump to today, entry edit/delete + Undo reload, and error retry.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Unit tests pass for all diary states with zero legacy imports.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none.
- **Rollback strategy:** revert the task commit.

## Review

Removed `testID`s: `diary-intake-card`, `diary-unconfigured-targets-banner`, `diary-intake-*-{target,delta,track,bar}`, `diary-error-message`, `diary-slot-*-code`.

Deviations to assess:

- Empty meal slots show one line of text, not `EmptyState` with `Orrery`.
- Entry rows still show the brand, which the wireframe omits.
- Macro cell and hero logic are copied from `features/home/DaySection.tsx`, which exports neither.
- The kit preview is a toggle inside the "Log food" section.

- [x] Independent review verdict: `PASS` (no Must fix). Maintainer decision: AC-10 `EmptyState` does not apply to empty meal slots. Follow-up outside File Scope: extract the hero and macro row shared with `features/home/DaySection.tsx`.
