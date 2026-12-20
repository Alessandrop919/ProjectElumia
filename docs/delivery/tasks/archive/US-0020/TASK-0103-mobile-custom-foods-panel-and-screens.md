# TASK-0103: Mobile: Custom Foods Panel & Create/Edit Custom Food Screens

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0103`
- **Tracking Issue:** `#157`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0100`
- **Size estimate:** `4 files / ~290 lines`

## Technical Objective

Implement private Custom Foods management (`CustomFoodsPanel`, shared `CustomFoodForm`, and `(app)/nutrition/custom-foods/new` + `[id]` screens) supporting pre-fill from not-found/incomplete barcode scans (`?barcode=&name=&brand=`), localized decimal input, `409` duplicate feedback, and delete confirmation explaining historical snapshot preservation (`AC-6`, `AC-7`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 4.2 (custom-foods routes; lines 621–631) & Section 4.4 (`Custom Foods Panel`; lines 671–672)
  - `apps/mobile/src/features/nutrition/formatting.ts` *(created in `TASK-0100`)*
- **Files to create / modify:**
  - Create `apps/mobile/src/features/nutrition/CustomFoodsPanel.tsx`
  - Create `apps/mobile/src/features/nutrition/CustomFoodForm.tsx`
  - Create `apps/mobile/src/app/(app)/nutrition/custom-foods/new.tsx`
  - Create `apps/mobile/src/app/(app)/nutrition/custom-foods/[id].tsx`
  - Create `apps/mobile/src/features/nutrition/__tests__/custom-foods.test.tsx` *(test)*
- **Files NOT to touch:** `apps/mobile/src/app/(app)/nutrition/index.tsx` (panel wired in `TASK-0107`), `apps/mobile/src/app/(app)/nutrition/lookup.tsx`, `apps/api/**`.

## Execution Plan

1. Create `CustomFoodsPanel.tsx` with search input (`listCustomFoods`), `+ New Custom Food` CTA, per-item `Edit` navigation, and `Delete` (`deleteCustomFood`) with explicit confirmation noting past diary entries and Saved Meals keep their recorded values.
2. Create `CustomFoodForm.tsx` validating name (`1..120`), optional brand (`1..80`), optional digit-only GTIN (`8`, `12`, `13`, `14`), `kcal/100g` (`0..1200`), and `P/C/F/100g` (`0..100`) with localized comma decimal parsing and preserving state on `409`/`422`/network errors.
3. Create `custom-foods/new.tsx` (pre-filling `?barcode=&name=&brand=` query params) and `custom-foods/[id].tsx` (loading and updating existing Custom Food).
4. Add `custom-foods.test.tsx` covering create pre-fill, `409` duplicate error preservation, edit, and delete confirmation.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests fail if barcode/name/brand pre-fill params are dropped, if invalid barcode lengths (`9` digits) or out-of-range macros submit, or if `409` errors clear entered form state.

## Security and Data Impact

- **Data / Auth / Storage:** Uses generated `@elumia/api-client` (`listCustomFoods`, `createCustomFood`, `updateCustomFood`, `deleteCustomFood`); strictly private user-owned records.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Forgetting to normalize empty brand/barcode strings to `null` would fail backend length/regex validation (`422`).
- **Rollback strategy:** Delete the 4 created source files and `custom-foods.test.tsx`.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings).
