# TASK-0102: Mobile: Daily 4-Slot Nutrition Diary Panel & Edit Entry Sheet

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0102`
- **Tracking Issue:** `#156`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0100`
- **Size estimate:** `3 files / ~290 lines`

## Technical Objective

Implement the `DiaryPanel` (timezone-aware date navigator driven by server `today_date`, `NUT.01 // DAILY INTAKE` rollup card, and four fixed meal slot cards `SLT.01 // BREAKFAST` .. `SLT.04 // SNACKS`) and `EditDiaryEntryModal` (adjust `quantity_g`, move `meal_slot`, or delete), mounting `DiaryPanel` in `(app)/nutrition/index.tsx` (`AC-3`, `AC-10`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 4.4 (`Diary Panel`; lines 652–660)
  - `apps/mobile/src/app/(app)/nutrition/index.tsx` *(created in `TASK-0100`)*
  - `apps/mobile/src/features/nutrition/formatting.ts` *(created in `TASK-0100`)*
- **Files to create / modify:**
  - Create `apps/mobile/src/features/nutrition/DiaryPanel.tsx`
  - Create `apps/mobile/src/features/nutrition/EditDiaryEntryModal.tsx`
  - Modify `apps/mobile/src/app/(app)/nutrition/index.tsx`
  - Create `apps/mobile/src/features/nutrition/__tests__/diary-panel.test.tsx` *(test)*
- **Files NOT to touch:** `apps/mobile/src/app/(app)/home.tsx`, `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/features/nutrition/CustomFoodsPanel.tsx`, `apps/mobile/src/features/nutrition/SavedMealsPanel.tsx`.

## Execution Plan

1. Build `DiaryPanel.tsx` calling `getNutritionDiaryDay` on focus/date change, rendering the `← Prev | TODAY · YYYY-MM-DD | Next →` navigator (with `Jump to Today` chip when `date !== today_date`), `NUT.01 // DAILY INTAKE` card (with `Targets` button and unconfigured prompt), and all 4 slot cards (`+ Add Food`, `Apply Meal`, and `Save as Meal` when `entries.length > 0`).
2. Build `EditDiaryEntryModal.tsx` supporting localized comma decimal `quantity_g` (`0.1..5000g`), `meal_slot` selector (`updateNutritionDiaryEntry`), and entry deletion (`deleteNutritionDiaryEntry`), refreshing day totals immediately.
3. Mount `DiaryPanel` in `src/app/(app)/nutrition/index.tsx` for the `diary` segment and add `diary-panel.test.tsx`.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:** Jest tests verify 4 fixed meal slots render even when empty, date navigation + `Jump to Today` uses server `today_date`, localized decimal comma edits (`125,5`) call `updateNutritionDiaryEntry` with `125.5`, invalid `<= 0` quantity is blocked, and `Save as Meal` appears only for non-empty slots.

## Security and Data Impact

- **Data / Auth / Storage:** Uses generated `@elumia/api-client` (`getNutritionDiaryDay`, `updateNutritionDiaryEntry`, `deleteNutritionDiaryEntry`); zero direct OFF calls.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Computing `"today"` from device clock instead of server `today_date` would drift from `app.profiles.timezone`.
- **Rollback strategy:** Revert `nutrition/index.tsx`; delete `DiaryPanel.tsx`, `EditDiaryEntryModal.tsx`, and `diary-panel.test.tsx`.

## Review

- [x] Independent review verdict: `PASS` (Round 1 `BLOCKED` -> 2 `DiaryPanel.tsx` date-navigation state findings resolved and verified in Round 2).
