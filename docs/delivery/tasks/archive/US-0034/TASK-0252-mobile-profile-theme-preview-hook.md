# TASK-0252: Mobile: move the Profile theme preview into a hook

- **ID:** `TASK-0252`
- **Tracking Issue:** `#375`
- **Parent User Story:** `US-0034` (`#372`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0250`
- **Size estimate:** `2 files / ~180 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Move the theme preview and its restore on leaving out of the `Profile` screen into `useThemePreview`, with no behavior change.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0034](../../../../requirements/user-stories/US-0034-first-light-profile-integrations.md) AC-2, `apps/mobile/src/app/(app)/profile/index.tsx`, `apps/mobile/src/features/profile/useDraft.ts`, `apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx` (theme preview cases)
- **Files to create / modify:** `apps/mobile/src/features/profile/useThemePreview.ts` (new), `apps/mobile/src/app/(app)/profile/index.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/features/theme/**`, API, schema, packages, and dependencies

## Execution Plan

1. Move the three theme drafts, the saved appearance ref, the revert, and the route and unmount effects into the hook.
2. Keep the sign-out and save paths from restoring the saved theme.
3. Run the unchanged Profile tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All pass; AC-2 covered.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a behavior of the current screen lost in the move.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (no findings).
