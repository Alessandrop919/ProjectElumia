# TASK-0104: Mobile: Food Lookup Screen (Custom Foods + OFF Search + Manual EAN/UPC + Quantity Sheet)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0104`
- **Tracking Issue:** `#158`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0100`
- **Size estimate:** `1 file / ~290 lines`

## Technical Objective

Implement `apps/mobile/src/app/(app)/nutrition/lookup.tsx` providing dual-resilient food lookup (`listCustomFoods` + debounced/submitted `searchOpenFoodFacts` with graceful `503` degradation), manual `EAN`/`UPC` lookup (`lookupFoodByBarcode`) on all platforms (including Web), native `Scan Barcode` trigger (omitted on Web), not-found -> pre-filled `Create Custom Food` recovery, and gram quantity logging sheet (`createNutritionDiaryEntry`) (`AC-3`, `AC-4`, `AC-5`, `AC-7`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 4.2 (`lookup` route) & Section 4.4 (`Food Lookup & Barcode Flow`; lines 625, 661–667)
  - `apps/mobile/src/features/nutrition/formatting.ts` *(created in `TASK-0100`)*
- **Files to create / modify:**
  - Create `apps/mobile/src/app/(app)/nutrition/lookup.tsx`
  - Create `apps/mobile/src/features/nutrition/__tests__/food-lookup.test.tsx` *(test)*
- **Files NOT to touch:** `apps/mobile/src/app/(app)/nutrition/scanner.tsx` (`TASK-0106`), `apps/mobile/package.json`, `apps/mobile/app.json`, `apps/api/**`.

## Execution Plan

1. Implement search input (`Style B` terminal underline) querying `listCustomFoods` and (for trimmed queries `>= 2` chars) `searchOpenFoodFacts` independently so `MY CUSTOM FOODS` stays usable and loggable when Open Food Facts returns `503 external_service_unavailable` (rendered with a retryable `ErrorBanner`).
2. Add action bar with `Scan Barcode` (rendered on iOS/Android, omitted on `Platform.OS === 'web'`), inline manual `EAN`/`UPC` digit lookup calling `lookupFoodByBarcode`, and `+ Custom Food`.
3. Handle `found === false` from barcode lookup with `"Barcode <code> not found"` and `Create Custom Food` pre-filling `barcode`, `prefill_name`, and `prefill_brand`.
4. Add the gram quantity logging sheet (`100` default, localized decimal comma support, `0.1..5000g`) calling `createNutritionDiaryEntry` for `(date, slot)` and add `food-lookup.test.tsx`.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests fail if OFF `503` hides/blocks Custom Foods, if `Scan Barcode` renders on Web, if not-found barcode fails to pass `prefill_name`/`prefill_brand`/`barcode` to `custom-foods/new`, or if invalid gram quantities submit.

## Security and Data Impact

- **Data / Auth / Storage:** Calls FastAPI exclusively via `@elumia/api-client`; mobile/Web clients never contact `world.openfoodfacts.org` directly (`ADR-0004`, `AC-4`).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Firing `searchOpenFoodFacts` on every keystroke without debounce or `< 2`-char guard would exhaust the `9 req/min` server-side search budget.
- **Rollback strategy:** Delete `apps/mobile/src/app/(app)/nutrition/lookup.tsx` and `food-lookup.test.tsx`.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings).
