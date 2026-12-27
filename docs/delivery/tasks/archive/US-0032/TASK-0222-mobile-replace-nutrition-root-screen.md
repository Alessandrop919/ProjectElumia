# TASK-0222: Mobile: Replace Nutrition root screen and enable sky behind dock

- **ID:** `TASK-0222`
- **Tracking Issue:** `#333`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0219`, `TASK-0220`, `TASK-0221`
- **Size estimate:** `3 files / ~210 lines`
- **Planned PR:** 5/5, into `feat/frontend-overhaul`

## Technical Objective

Replace `app/(app)/nutrition/index.tsx` and `app/(app)/nutrition/_layout.tsx` with First Light `Screen` and `SegmentedControl`, enable `sky` for `nutrition` in `app/(app)/_layout.tsx`, and adapt the three panel test suites. (Deleting the 4 unused legacy panel files runs in `TASK-0225` to stay within the 5-file DoR limit.)

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-1, AC-11, AC-12, `apps/mobile/src/app/(app)/nutrition/index.tsx`, `apps/mobile/src/app/(app)/nutrition/_layout.tsx`, `apps/mobile/src/app/(app)/_layout.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/nutrition/index.tsx`, `apps/mobile/src/app/(app)/nutrition/_layout.tsx`, `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/features/nutrition/__tests__/{diary-panel,saved-meals-panel,custom-foods}.test.tsx`
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, unmigrated tabs (`workouts`, `profile`)

## Execution Plan

1. Rebuild `nutrition/index.tsx` using First Light `Screen` (two columns from `960px` on `Diary`), header (`Nutrition` + `Targets` / `New meal` / `New food` action), and First Light `SegmentedControl` (`Diary | Meals | Foods`), keeping route param behavior (`view`, `date`, `apply_date`, `apply_slot`).
2. Update `nutrition/_layout.tsx` (`contentStyle` using `useTheme().firstLight.palette.sky`) and enable `sky = segments[1] === 'home' || segments[1] === 'nutrition'` in `app/(app)/_layout.tsx`.
3. Adapt `diary-panel.test.tsx`, `saved-meals-panel.test.tsx`, and `custom-foods.test.tsx` to render the First Light views (removing `diary-intake-card`, `diary-unconfigured-targets-banner`, `diary-intake-*-{target,delta,track,bar}`, `saved-meals-controls-card`, `saved-meal-card-{id}`, `custom-foods-controls-card`, `custom-food-card-{id}` expectations).

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All mobile checks pass; zero imports from `@/components/*`, `@/features/theme/tokens`, or `ConfirmModal` remain in `app/(app)/nutrition/**` or `features/nutrition/**`.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Wiring `DiaryView`: use its render prop for `Screen`'s `side` without remounting `Screen`/`SegmentedControl` on view switches; bump `reloadKey` from the apply sheet's `onUndone` (detail screen and meals list, otherwise the diary stays stale until focus or date change); keep `DiaryView` mounted across view switches so a late `Undo` reaches it; keep `testID="diary-targets-button"` on the header. Also removed: `diary-error-message`, `diary-slot-*-code`, `saved-meal-card-{id}-{code,telemetry}`, `saved-meals-load-error-message`, `custom-food-delete-modal`, `custom-foods-load-error-message`, `custom-foods-delete-error-{message,dismiss}`. `testID` drift on removed Observatory wrappers (`diary-intake-*-{track,bar}`, `*-card`, `*-badge`); update tests explicitly per `US-0032` "Removed from Nutrition".
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; fixed: stale diary after returning to the Diary view).

### Deviations to assess

- Files outside File Scope: new `features/nutrition/diary-changes.ts`; `app/(app)/nutrition/saved-meals/[id].tsx` (passes `onUndone`); `features/profile/__tests__/home-shell.test.tsx`; `features/nutrition/__tests__/saved-meal-editor.test.tsx`.
- Execution Plan step 1: the header has no `New meal` / `New food` action; `SavedMealsView` and `CustomFoodsView` render their own create buttons.
- Verification: the four legacy panel files under `features/nutrition/` still import legacy modules until `TASK-0225` deletes them.
