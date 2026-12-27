# TASK-0225: Mobile: Remove unused legacy nutrition panel files

- **ID:** `TASK-0225`
- **Tracking Issue:** `#336`
- **Parent User Story:** `US-0032` (`#313`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0222`
- **Size estimate:** `4 files / ~0 lines`
- **Planned PR:** 5/5, into `feat/frontend-overhaul`

## Technical Objective

Delete the four unused legacy Observatory panel files (`DiaryPanel.tsx`, `EditDiaryEntryModal.tsx`, `SavedMealsPanel.tsx`, `CustomFoodsPanel.tsx`) after `TASK-0222` switches `app/(app)/nutrition/index.tsx` and the panel test suites to First Light.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-12
- **Files to create / modify:** remove `apps/mobile/src/features/nutrition/DiaryPanel.tsx`, `apps/mobile/src/features/nutrition/EditDiaryEntryModal.tsx`, `apps/mobile/src/features/nutrition/SavedMealsPanel.tsx`, `apps/mobile/src/features/nutrition/CustomFoodsPanel.tsx`
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, unmigrated tabs

## Execution Plan

1. Grep the repository to confirm zero remaining imports of `DiaryPanel`, `EditDiaryEntryModal`, `SavedMealsPanel`, or `CustomFoodsPanel`.
2. Delete the four files.
3. Run mobile typecheck, lint, and tests to confirm zero regressions and zero legacy imports under `nutrition/`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All mobile checks pass; zero imports from `@/components/*`, `@/features/theme/tokens`, or `ConfirmModal` remain in `app/(app)/nutrition/**` or `features/nutrition/**`.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none once grep confirms zero callers.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; fixed: stale names in the mobile README nutrition invariant).

### Deviations to assess

- File outside File Scope: `apps/mobile/README.md` (nutrition file listing).
