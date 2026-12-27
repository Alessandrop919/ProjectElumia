# TASK-0204: Mobile: Position Toast above the dock

- **ID:** `TASK-0204`
- **Tracking Issue:** `#315`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0203`
- **Size estimate:** `2 files / ~60 lines`
- **Planned PR:** 1/5, into `feat/frontend-overhaul`

## Technical Objective

Move `ToastProvider` above the bottom dock when the dock is visible (removing the `shortcut:` in `Toast.tsx`), while keeping bottom safe-area placement when the dock is hidden or positioned on the left (`>= 960px`).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-9, `apps/mobile/src/ui/primitives/Toast.tsx`, `apps/mobile/src/ui/shell/Dock.tsx` (`dockReservedSpace`, `dockHidden`, `useDockLayout`)
- **Files to create / modify:** `apps/mobile/src/ui/primitives/Toast.tsx`, `apps/mobile/src/ui/primitives/__tests__/Toast.test.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, `apps/mobile/src/ui/shell/Dock.tsx`

## Execution Plan

1. Replace `<SafeAreaView edges={['bottom', 'left', 'right']}>` in `ToastProvider` with a `View` padded via `useSafeAreaInsets()` so `dockReservedSpace('bottom', insets)` never double-counts `insets.bottom`. Compute bottom offset using `useSegments()`, `useDockLayout()`, and `dockReservedSpace('bottom', insets)` when `segments[0] === '(app)' && !dockHidden(segments)` and layout is `'bottom'`.
2. When dock is hidden or on the left (`'left'`), place the toast above the bottom safe area (offsetting left by `dockReservedSpace('left', insets).left` when left-docked).
3. Add targeted unit tests in `Toast.test.tsx` for bottom-docked, dock-hidden, and left-docked layouts.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Toast never overlaps the bottom dock on phone routes and sits cleanly above safe area on sub-screens and desktop.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** `useSegments` in isolated unit tests outside Expo Router. Guard safely when segments are empty.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (isolated `Independent Reviewer` found 0 Must/Should/Nice-to-have items).
