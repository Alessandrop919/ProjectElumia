# TASK-0100: Mobile: Nutrition Formatting Helpers, Precision Dock 4th Tab & Nutrition Stack Shell

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0100`
- **Tracking Issue:** `#154`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0099`
- **Size estimate:** `5 files / ~240 lines`

## Technical Objective

Add shared nutrition formatting/parsing helpers, cross-tab diary navigation (`openNutritionDiary`), the 4th active **Nutrition** tab in the Style A Precision Dock (`dockCell` `paddingHorizontal: 4`, `wideWebDock` `maxWidth: 600`, nested-route dock hide rule), and the `(app)/nutrition/` Expo Router stack + `Diary | Meals | Foods` segmented shell (`AC-3`, `AC-10`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 4.2 (lines 611–631)
  - [apps/mobile/src/app/(app)/_layout.tsx](../../../../../apps/mobile/src/app/(app)/_layout.tsx)
  - [apps/mobile/src/app/(app)/workouts/_layout.tsx](../../../../../apps/mobile/src/app/(app)/workouts/_layout.tsx) and [apps/mobile/src/features/workouts/open-history.ts](../../../../../apps/mobile/src/features/workouts/open-history.ts)
- **Files to create / modify:**
  - Create `apps/mobile/src/features/nutrition/formatting.ts`
  - Create `apps/mobile/src/features/nutrition/open-nutrition-diary.ts`
  - Modify `apps/mobile/src/app/(app)/_layout.tsx`
  - Create `apps/mobile/src/app/(app)/nutrition/_layout.tsx`
  - Create `apps/mobile/src/app/(app)/nutrition/index.tsx`
  - Modify `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx` *(test)*
- **Files NOT to touch:** `apps/mobile/src/app/(app)/home.tsx` (`TASK-0101`), `apps/mobile/package.json`, `apps/mobile/app.json`, `apps/api/**`.

## Execution Plan

1. Create `formatting.ts` (tabular `kcal`/macro formatters, localized decimal comma parser `,` -> `.`, `YYYY-MM-DD` date step helpers, canonical 4-slot metadata) and `open-nutrition-diary.ts` (mirroring `open-history.ts`).
2. Update `src/app/(app)/_layout.tsx` to add the `nutrition` tab (`tab-nutrition`, `SymbolView` `fork.knife` / `restaurant`), set `dockCell` `paddingHorizontal: 4` and `wideWebDock` `maxWidth: 600`, and hide the dock when `segments[0] === '(app)' && segments[1] === 'nutrition' && segments.length > 2`.
3. Create `src/app/(app)/nutrition/_layout.tsx` (`export const unstable_settings = { initialRouteName: 'index' }`) and `src/app/(app)/nutrition/index.tsx` (`Diary | Meals | Foods` `SegmentedControl` synced to `?view=`).
4. Update `home-shell.test.tsx` for the 4-tab Precision Dock (`Home · Workouts · Nutrition · Profile`) and `maxWidth: 600` layout assertions.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:** Typecheck, lint, and Jest pass; tests verify 4 Precision Dock tabs, dock hide behavior on nested `nutrition/*` routes, localized decimal comma parsing edge cases, and zero ad-hoc hex colors.

## Security and Data Impact

- **Data / Auth / Storage:** `none` (client navigation shell and pure formatting utilities).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Missing `unstable_settings = { initialRouteName: 'index' }` breaks `{ withAnchor: true }` cross-tab navigation from `Home` into nested nutrition routes.
- **Rollback strategy:** Revert `_layout.tsx`, delete `src/app/(app)/nutrition/*` and `src/features/nutrition/*`, and revert `home-shell.test.tsx`.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings).
