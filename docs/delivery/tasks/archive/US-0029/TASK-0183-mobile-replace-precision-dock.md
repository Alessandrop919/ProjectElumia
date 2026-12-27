# TASK-0183: Mobile: Use the new dock, remove the old one

- **ID:** `TASK-0183`
- **Tracking Issue:** `#279`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0181, TASK-0182`
- **Size estimate:** `2 files / ~290 lines`
- **Planned PR:** 7/7, into `feat/frontend-overhaul`

## Technical Objective

Use the new dock, remove the old one. Values and behavior are those of DESIGN_SYSTEM.md Sections 9.1 and 12.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Sections 9.1 and 12, `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx`, `apps/mobile/src/app/(app)/_layout.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/README.md`
- **Files NOT to touch:** route files other than the tab layout, `apps/mobile/src/components/**`

## Execution Plan

1. Render the new dock and quick log sheet in the tab layout and reserve their space.
2. Remove the old dock, its icons, and its styles.
3. Keep the rules for hidden routes unchanged.
4. Update the assertions on the old look, and the test files that import `PrecisionDock`.
5. Update the contract in `README.md`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Routes and hidden routes kept, content never covered.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** content could be covered on old screens; checked on all four sections.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no Must fix or Should fix).
