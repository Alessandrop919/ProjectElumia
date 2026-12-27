# TASK-0260: Mobile: First Light PreferencesSection

- **ID:** `TASK-0260`
- **Tracking Issue:** `#383`
- **Parent User Story:** `US-0034` (`#372`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0251, TASK-0254`
- **Size estimate:** `2 files / ~200 lines`
- **Planned PR:** 3/3, into `feat/frontend-overhaul`

## Technical Objective

Build the preferences section: display name, locale, timezone, units, the two targets, and field errors.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0034](../../../../requirements/user-stories/US-0034-first-light-profile-integrations.md) AC-1, AC-3, AC-9, `apps/mobile/src/app/(app)/profile/index.tsx`, `apps/mobile/src/ui/primitives/SelectField.tsx`, `apps/mobile/src/features/profile/useProfileForm.ts`
- **Files to create / modify:** `apps/mobile/src/features/profile/PreferencesSection.tsx` (new), `apps/mobile/src/ui/kit/KitScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/features/theme/**`, API, schema, packages, and dependencies

## Execution Plan

1. Build the section with data by props and the `testID` values of the story rule (`profile-unit`).
2. Show server field errors on their fields.
3. Add a kit section.
4. Add tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All pass; AC-1, AC-3, AC-9 covered.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a behavior of the current screen lost in the move.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (round 2; one missing test and two minor points fixed).
