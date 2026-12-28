# TASK-0303: Mobile: visible ghost buttons and an icon on Save as meal

- **ID:** `TASK-0303`
- **Tracking Issue:** `#452`
- **Parent User Story:** `US-0038` (`#442`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0301`
- **Size estimate:** `2 files / ~50 lines`
- **Planned PR:** 1/1

## Technical Objective

Give the `ghost` button a visible border, let `Button` show an optional icon, and use it on `Save as meal` (AC-3, AC-4).

Story: [US-0038](../../../../requirements/user-stories/US-0038-clear-dock-buttons.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/DESIGN_SYSTEM.md` Section 7 (Button), Section 10; `apps/mobile/src/ui/primitives/Button.tsx`; `apps/mobile/src/features/nutrition/DiaryView.tsx` (slot actions)
- **Files to create / modify:** `apps/mobile/src/ui/primitives/Button.tsx`, `apps/mobile/src/features/nutrition/DiaryView.tsx`; tests `apps/mobile/src/ui/primitives/__tests__/Button.test.tsx`, `apps/mobile/src/features/nutrition/__tests__/DiaryView.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Add the `controlBorder` edge to `ghost` only, without changing the size of the button.
2. Add an optional `icon` (`IconName`) before the label, hidden from screen readers and hidden with the label while loading.
3. Pass an icon from the current set on `Save as meal`.
4. Check the screens that use `ghost`, including toasts and form errors, at `390px` and desktop.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover the border on `ghost` only, the icon, and the unchanged accessible name. No `ghost` button overflows at `390px`.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (no findings)
