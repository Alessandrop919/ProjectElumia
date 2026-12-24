# TASK-0128: Mobile: Home Stack and Cross-Tab Navigation State

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0128`
- **Tracking Issue:** `#199`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `5 files / ~60 lines`

## Technical Objective

Turn `Home` into a folder with its own stack, keep `Diary` and `History` closing leftover screens through the parent tabs state, and let `openNutritionDiary` take a date (`AC-9`, `AC-11`, `AC-13`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 4.1 (lines 355–359) and Files rows 10, 11, 13, and 14 (lines 467–475)
  - `apps/mobile/src/app/(app)/profile/_layout.tsx`
  - `apps/mobile/src/features/workouts/open-history.ts`
  - `apps/mobile/src/app/(app)/nutrition/index.tsx` (`date` parameter)
- **Files to create / modify:**
  - Delete `apps/mobile/src/app/(app)/home.tsx`, moved to `apps/mobile/src/app/(app)/home/index.tsx`
  - Create `apps/mobile/src/app/(app)/home/_layout.tsx`
  - Modify `apps/mobile/src/features/nutrition/DailyNutritionCard.tsx`
  - Modify `apps/mobile/src/features/nutrition/open-nutrition-diary.ts`
  - Tests: `apps/mobile/jest.setup.ts`, `targets-and-home-card.test.tsx`, `formatting.test.ts`, `history-navigation.test.tsx`
- **Files NOT to touch:** `apps/mobile/src/features/workouts/open-history.ts`, `apps/mobile/src/app/(app)/_layout.tsx` (the tab name stays `home`), and `Home` content.

## Execution Plan

1. Move `home.tsx` to `home/index.tsx` and add the layout, copied from `profile/_layout.tsx`.
2. Pass `navigation.getParent()?.getState()` to `openHistory` and `openNutritionDiary`.
3. Add the optional `date` to `openNutritionDiary`, on both of its navigations.
4. Add `getParent` to the navigation mocks and mount the new layout in the real-router test.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`.
- **Expected verification outcomes:**
  - Real router: `History` from `Home` still closes leftover screens and keeps a workout draft.
  - `openNutritionDiary` with and without `date`, including the leftover-screen case.
  - The dock still has four tabs, and `/(app)/home` still opens `Home`.

## Security and Data Impact

- **Data / Auth / Storage:** `none`.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the wrong navigation state silently keeps leftover screens; covered by the real-router test.
- **Rollback strategy:** restore `home.tsx` and revert the two nutrition files.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings; one comment wording fix applied).
