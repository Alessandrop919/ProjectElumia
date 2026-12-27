# TASK-0223: Mobile: Quick-log one-tap nutrition actions helper

- **ID:** `TASK-0223`
- **Tracking Issue:** `#334`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0222`
- **Size estimate:** `2 files / ~170 lines`
- **Planned PR:** 5/5, into `feat/frontend-overhaul`

## Technical Objective

Build `features/nutrition/quick-log-actions.ts` to load yesterday's diary (`getNutritionDiaryDay`) and saved meals (`listSavedMeals`), copy yesterday's entries for a selected meal slot via `createNutritionDiaryEntry`, apply a saved meal via `applySavedMeal`, and undo created diary entries via `deleteNutritionDiaryEntry` using existing API endpoints only.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-13, `apps/mobile/src/features/nutrition/formatting.ts`, `apps/mobile/src/ui/shell/QuickLogSheet.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/quick-log-actions.ts`, `apps/mobile/src/features/nutrition/__tests__/quick-log-actions.test.ts`
- **Files NOT to touch:** `apps/api/**`, `packages/api-client/**`, `apps/mobile/src/components/**`

## Execution Plan

1. Implement `copySlotEntriesToDate(entries, targetDate, targetSlot)` returning created entry IDs (preserving each entry's `per 100g` snapshot and `quantity_g`, ignoring `401`).
2. Implement `applySavedMealQuick(mealId, targetDate, targetSlot)` returning created entry IDs, and `undoDiaryEntries(entryIds)` deleting created entries cleanly.
3. Write unit tests covering yesterday-slot copy (custom & OFF snapshots), partial failure handling, saved meal apply, and undo deletion.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Unit tests verify exact API payloads, snapshot preservation, and undo cleanup.

## Security and Data Impact

- **Data / Auth / Storage:** none (uses existing authenticated nutrition endpoints only).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** copying multiple entries from yesterday executes one `POST` per item; handle partial errors cleanly and return created IDs.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 1, no Must or Should fix).

### Deviations to assess

- Execution Plan step 1 says each entry keeps its per-100g snapshot: the create endpoint takes only `custom_food_id` and `quantity_g` for custom entries, so those are copied with the current food values (no API change is allowed); Open Food Facts entries keep their snapshot.
- Execution Plan step 2: `applySavedMealQuick` takes the meal (`id`, `item_count`), not `mealId`.
