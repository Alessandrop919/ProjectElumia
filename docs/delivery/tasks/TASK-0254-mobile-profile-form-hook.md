# TASK-0254: Mobile: move Profile form state and save into a hook

- **ID:** `TASK-0254`
- **Tracking Issue:** `#377`
- **Parent User Story:** `US-0034` (`#372`)
- **Status:** `Ready`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0253`
- **Size estimate:** `2 files / ~260 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Move the `Profile` form state and save out of the screen into `useProfileForm`, with no behavior change.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0034](../../requirements/user-stories/US-0034-first-light-profile-integrations.md) AC-1, AC-2, `apps/mobile/src/app/(app)/profile/index.tsx`, `apps/mobile/src/features/profile/profile-form.ts`, `apps/mobile/src/features/profile/useThemePreview.ts`, `apps/mobile/src/features/profile/useDraft.ts`
- **Files to create / modify:** `apps/mobile/src/features/profile/useProfileForm.ts` (new), `apps/mobile/src/app/(app)/profile/index.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/features/theme/**`, API, schema, packages, and dependencies

## Execution Plan

1. Move the drafts, avatar handlers, errors, saving flag, and save into the hook.
2. Make the screen render from the hook result.
3. Run the unchanged Profile tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All pass; AC-1, AC-2 covered.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a behavior of the current screen lost in the move.
- **Rollback strategy:** revert the task commit.

## Review

- [ ] Independent review verdict: `pending`.
