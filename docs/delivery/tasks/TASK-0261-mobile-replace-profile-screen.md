# TASK-0261: Mobile: replace the Profile screen

- **ID:** `TASK-0261`
- **Tracking Issue:** `#384`
- **Parent User Story:** `US-0034` (`#372`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0252, TASK-0254, TASK-0258, TASK-0259, TASK-0260`
- **Size estimate:** `5 files / ~300 lines`
- **Planned PR:** 3/3, into `feat/frontend-overhaul`

## Technical Objective

Replace the `Profile` screen with First Light (appearance, `Integrations` row, save, saved message, sign out, theme mode error), turn on the sky for `Profile`, and remove `UserAvatar` with its tests. The size estimate counts new lines, not removed ones.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0034](../../requirements/user-stories/US-0034-first-light-profile-integrations.md) AC-1, AC-2, AC-8, AC-10, `apps/mobile/src/app/(app)/profile/index.tsx`, `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/app/(app)/profile/_layout.tsx`, `apps/mobile/src/components/UserAvatar.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/profile/index.tsx`, `apps/mobile/src/app/(app)/profile/_layout.tsx`, `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/components/UserAvatar.tsx` (removed), `apps/mobile/README.md` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/features/theme/**`, API, schema, packages, and dependencies

## Execution Plan

1. Compose the screen from the sections with `Screen`, two columns from `960px`.
2. Turn on the sky for `Profile`.
3. Remove `UserAvatar` and its test cases after checking importers.
4. Adapt the Profile, integrations entry, and shell tests.
5. Record removed `testID` values here and update the README.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All pass; AC-1, AC-2, AC-8, AC-10 covered.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a behavior of the current screen lost in the move.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: `pending`.
