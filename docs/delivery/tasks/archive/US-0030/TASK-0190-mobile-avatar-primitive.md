# TASK-0190: Mobile: Avatar

- **ID:** `TASK-0190`
- **Tracking Issue:** `#294`
- **Parent User Story:** `US-0030` (`#288`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0185`
- **Size estimate:** `2 files / ~80 lines`
- **Planned PR:** 2/3, into `feat/frontend-overhaul`

## Technical Objective

Build the avatar of DESIGN_SYSTEM.md Section 7.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7, `apps/mobile/src/components/UserAvatar.tsx`, `apps/mobile/src/features/profile/avatar.ts`
- **Files to create / modify:** `apps/mobile/src/ui/primitives/Avatar.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Draw a circle with the image, or initials on `fill`.
2. Show initials while the image loads and after it fails; try again when the URL changes.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** No image, loading, failure, changed URL, empty name.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

Deviations to assess: the existing kit header list in `apps/mobile/src/ui/kit/__tests__/KitScreen.test.tsx` gained the new section title (outside File Scope).

- [x] Independent review verdict: `PASS` (round 2; one large-text finding resolved).
