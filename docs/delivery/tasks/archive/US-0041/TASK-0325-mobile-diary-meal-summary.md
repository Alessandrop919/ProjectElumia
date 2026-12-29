# TASK-0325: Mobile: diary with one row per meal

- **ID:** `TASK-0325`
- **Tracking Issue:** `#474`
- **Parent User Story:** `US-0041` (`#445`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0324`
- **Size estimate:** `2 files / ~200 lines`
- **Planned PR:** 1/1

## Technical Objective

Replace the meal details in the diary with one summary row per meal that opens its page (AC-1).

Story: [US-0041](../../../../requirements/user-stories/US-0041-meal-pages.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/nutrition/DiaryView.tsx` (`side`); `apps/mobile/src/features/nutrition/MealView.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/DiaryView.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `apps/mobile/src/features/nutrition/__tests__/DiaryView.test.tsx`, `apps/mobile/src/features/nutrition/__tests__/diary-panel.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Show name, calories, up to 3 photos with the number of the others, and the `+`.
2. Open the page from the row. The `+` is a separate control, not inside it.
3. Remove the entry list, edit sheet, and slot actions that moved to the page, with their props, and update the use in the design kit.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover 0, 1, 3, and 4 foods, both controls, and the date passed to the page.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings; 1 non-blocking nice-to-have noted on `overflowBadge` `minHeight`)
