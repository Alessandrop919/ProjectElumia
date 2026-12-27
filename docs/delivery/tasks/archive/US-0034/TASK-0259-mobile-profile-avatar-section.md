# TASK-0259: Mobile: First Light AvatarSection

- **ID:** `TASK-0259`
- **Tracking Issue:** `#382`
- **Parent User Story:** `US-0034` (`#372`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0250`
- **Size estimate:** `3 files / ~160 lines`
- **Planned PR:** 3/3, into `feat/frontend-overhaul`

## Technical Objective

Build the avatar section: avatar, name and email, `Regenerate`, style `ChipGroup`, and avatar error. `Avatar` gets a `size` prop for the `80` wide preview.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0034](../../../../requirements/user-stories/US-0034-first-light-profile-integrations.md) AC-1, `apps/mobile/src/app/(app)/profile/index.tsx`, `apps/mobile/src/ui/primitives/Avatar.tsx`, `apps/mobile/src/ui/primitives/ChipGroup.tsx`
- **Files to create / modify:** `apps/mobile/src/features/profile/AvatarSection.tsx` (new), `apps/mobile/src/ui/primitives/Avatar.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/features/theme/**`, API, schema, packages, and dependencies

## Execution Plan

1. Add the `size` prop without changing existing callers.
2. Build the section with data by props.
3. Add a kit section.
4. Add tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All pass; AC-1 covered.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a behavior of the current screen lost in the move.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (round 2; one missing test and two minor points fixed).
