# TASK-0221: Mobile: First Light CustomFoodsView

- **ID:** `TASK-0221`
- **Tracking Issue:** `#332`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0203`
- **Size estimate:** `2 files / ~230 lines`
- **Planned PR:** 4/5, into `feat/frontend-overhaul`

## Technical Objective

Build the First Light `CustomFoodsView` (`features/nutrition/CustomFoodsView.tsx`) with 200ms debounced `TextField` search, `Load more` pagination, `EmptyState` with `Orrery`, `Dialog` delete confirmation (replacing `ConfirmModal`), `Skeleton`, and `LoadError`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-7, AC-10, AC-11, `apps/mobile/src/features/nutrition/CustomFoodsPanel.tsx`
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

- [ ] Independent review verdict: `pending`.
