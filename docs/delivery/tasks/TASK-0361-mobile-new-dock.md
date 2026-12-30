# TASK-0361: Mobile: use the chosen dock

- **ID:** `TASK-0361`
- **Tracking Issue:** `#510`
- **Parent User Story:** `US-0045` (`#449`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0360`
- **Size estimate:** `3 files / ~200 lines`
- **Planned PR:** 3/3

## Technical Objective

Replace the dock with the one the user chose and remove the proposals (AC-7, AC-8).

Story: [US-0045](../../requirements/user-stories/US-0045-symbols-figures-dock.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; the user's choice, written in the PR of `TASK-0360`; `apps/mobile/src/ui/shell/Dock.tsx` and the users of `DOCK_SIZE`; `docs/designs/DESIGN_SYSTEM.md` Sections 9.1, 9.2
- **Files to create / modify:** `apps/mobile/src/ui/shell/Dock.tsx`, `apps/mobile/src/ui/kit/DockProposals.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `apps/mobile/src/ui/shell/__tests__/Dock.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Move the chosen form into `Dock.tsx`. Keep props, `testID` values, reserved space, and hiding rules.
2. Delete `DockProposals.tsx`.
3. Check the active workout pill, toasts, and content at the end of long screens.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover every section in both layouts and the change at `960px`. The light defects of `US-0038` do not come back.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [ ] Independent review verdict: `pending`
