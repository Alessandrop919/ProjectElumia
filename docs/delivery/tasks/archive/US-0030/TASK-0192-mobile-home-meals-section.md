# TASK-0192: Mobile: Home meals section

- **ID:** `TASK-0192`
- **Tracking Issue:** `#296`
- **Parent User Story:** `US-0030` (`#288`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0188, TASK-0189`
- **Size estimate:** `2 files / ~150 lines`
- **Planned PR:** 2/3, into `feat/frontend-overhaul`

## Technical Objective

Build the list of the four meals of today. It receives ready-made data and makes no request.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0030](../../../../requirements/user-stories/US-0030-first-light-home.md) AC-5, AC-10, `apps/mobile/src/features/nutrition/formatting.ts`
- **Files to create / modify:** `apps/mobile/src/features/home/MealsSection.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. List breakfast, lunch, dinner, and snacks with food names and calories, or as empty.
2. Give each an icon button named after its meal, and the section one action for the diary.
3. Add skeleton and load error.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Empty day, one and many foods, long names, each action with its meal, loading, error.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

Deviations to assess: the kit header list test gained "Home meals" and "Meals"; the diary action is labelled "Open diary" (not in the preview); food names wrap instead of being truncated; rows read "N kcal".

For TASK-0195: `home-log-food-button` is replaced by one button per meal; `DaySection` takes the daily summary type while this list takes the diary day (no `entry_count`), so the shared diary request needs a narrower `DaySection` data type.

- [x] Independent review verdict: `PASS`.
