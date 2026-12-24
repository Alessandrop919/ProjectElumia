# TASK-0101: Mobile: Home SEC.01 Daily Nutrition Card & Daily Targets Editor Screen

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0101`
- **Tracking Issue:** `#155`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0100`
- **Size estimate:** `3 files / ~280 lines`

## Technical Objective

Build `DailyNutritionCard` (`SEC.01 // DAILY NUTRITION`) on `Home` (bumping Weekly Telemetry to `SEC.02` and Account & Theme to `SEC.03`) and the `(app)/nutrition/targets` manual daily calorie/macro target editor screen across all 10 Space Themes with zero ad-hoc hex colors (`AC-2`, `AC-10`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 4.3 (`Home` card order & `DailyNutritionCard`; lines 632–651)
  - [apps/mobile/src/app/(app)/home/index.tsx](../../../../../apps/mobile/src/app/(app)/home/index.tsx)
  - `apps/mobile/src/features/nutrition/formatting.ts` and `apps/mobile/src/features/nutrition/open-nutrition-diary.ts` *(created in `TASK-0100`)*
- **Files to create / modify:**
  - Create `apps/mobile/src/features/nutrition/DailyNutritionCard.tsx`
  - Modify `apps/mobile/src/app/(app)/home.tsx`
  - Create `apps/mobile/src/app/(app)/nutrition/targets.tsx`
  - Modify `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx` *(test)*
  - Create `apps/mobile/src/features/nutrition/__tests__/targets-and-home-card.test.tsx` *(test)*
- **Files NOT to touch:** `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/app/(app)/nutrition/index.tsx`, `apps/api/**`.

## Execution Plan

1. Create `DailyNutritionCard.tsx` fetching `getNutritionDailySummary` on focus (ignoring `401` during logout), rendering 4-column tabular KPI cells (`KCAL`, `PROTEIN`, `CARBS`, `FAT`), `2px` progress bars (`warn` when `> 110%` kcal), unconfigured (`[targets: unconfigured]` + `Set Targets`) / configured (`Diary` via `openNutritionDiary`) / loading / retryable error states, and primary `brandAmber` `+ Log Food` CTA.
2. Update `home.tsx` to render `DailyNutritionCard` as `SEC.01 // DAILY NUTRITION` and bump `WeeklySummaryCard` to `SEC.02 // WEEKLY TELEMETRY` and preferences to `SEC.03 // ACCOUNT & THEME`.
3. Create `src/app/(app)/nutrition/targets.tsx` reading `getNutritionTargets` and saving `upsertNutritionTargets` (`500..15000 kcal`, `0..2000g` P/C/F, localized comma decimals, preserving input on validation/network error).
4. Update `home-shell.test.tsx` and add `targets-and-home-card.test.tsx`.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests verify `SEC.01` -> `SEC.02` -> `SEC.03` ordering on `Home`, unconfigured vs. configured target states without `404`, retryable error banner, and target validation bounds (`< 500` or `> 15000` kcal rejected while preserving entered values).

## Security and Data Impact

- **Data / Auth / Storage:** Uses generated `@elumia/api-client` (`getNutritionDailySummary`, `getNutritionTargets`, `upsertNutritionTargets`); ignores `401` on logout transition.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Updating `SEC.01`/`SEC.02` header text on `Home` without updating existing `home-shell.test.tsx` assertions will fail tests; update both in this task.
- **Rollback strategy:** Revert `home.tsx` and `home-shell.test.tsx`; delete `DailyNutritionCard.tsx`, `targets.tsx`, and `targets-and-home-card.test.tsx`.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings).
