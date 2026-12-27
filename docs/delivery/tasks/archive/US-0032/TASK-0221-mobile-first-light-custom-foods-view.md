# TASK-0221: Mobile: First Light CustomFoodsView

- **ID:** `TASK-0221`
- **Tracking Issue:** `#332`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0203`
- **Size estimate:** `2 files / ~230 lines`
- **Planned PR:** 4/5, into `feat/frontend-overhaul`

## Technical Objective

Build the First Light `CustomFoodsView` (`features/nutrition/CustomFoodsView.tsx`) with 200ms debounced `TextField` search, `Load more` pagination, `EmptyState` with `Orrery`, `Dialog` delete confirmation (replacing `ConfirmModal`), `Skeleton`, and `LoadError`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-7, AC-10, AC-11, `apps/mobile/src/features/nutrition/CustomFoodsPanel.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/CustomFoodsView.tsx`, `apps/mobile/src/features/nutrition/__tests__/CustomFoodsView.test.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files NOT to touch:** `apps/mobile/src/features/nutrition/CustomFoodsPanel.tsx`, `apps/mobile/src/app/(app)/nutrition/index.tsx`, `apps/mobile/src/components/**`

## Execution Plan

1. Implement `CustomFoodsView` using `TextField`, `Button`, `EmptyState`, `Dialog`, `Skeleton`, and `LoadError`.
2. Preserve 200ms debounced search + immediate submit, `useFocusEffect` reload, offset pagination (`PAGE_LIMIT = 100`), `deleteLockRef`, optimistic removal on delete, `401` silence, and `custom-foods-*` / `custom-food-*` `testID`s.
3. Add to `KitScreen.tsx` and write unit tests covering search, pagination, empty state, and `Dialog` delete confirmation.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Unit tests pass with zero legacy imports.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none.
- **Rollback strategy:** revert the task commit.

## Review

Removed `testID`s: `custom-food-delete-modal` (now `custom-food-delete`), `custom-foods-load-error-message`, `custom-foods-delete-error-{message,dismiss}`.

Deviations to assess:

- A failed delete shows `LoadError` naming the food; "Try again" reopens the confirmation dialog.
- "Load more" is hidden while the listed results belong to a different search.
- Kit preview is a toggle inside the "Custom food form" section.
- Copy and layout changes on rows and buttons; new `custom-foods-count`; new optional props `loadFoods`, `deleteFood`, `onNavigate`.
- A reload already in flight when a delete succeeds can briefly bring the food back (same as the old panel).

- [x] Independent review verdict: `PASS` (round 2; fixed: 404 on delete, retry reopens the dialog, in-flight guard test, empty state with more pages). `Nice to have`: the count can drop by one too many after a failed delete plus a reload.
