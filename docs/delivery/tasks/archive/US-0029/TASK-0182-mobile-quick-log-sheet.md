# TASK-0182: Mobile: Quick log sheet with two links

- **ID:** `TASK-0182`
- **Tracking Issue:** `#278`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0163, TASK-0169`
- **Size estimate:** `2 files / ~90 lines`
- **Planned PR:** 7/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: quick log sheet with two links. Values and behavior are those of DESIGN_SYSTEM.md Section 9.1.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 9.1, `apps/mobile/src/features/nutrition/open-nutrition-diary.ts`
- **Files to create / modify:** `apps/mobile/src/ui/shell/QuickLogSheet.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Build a sheet with "Log food" and "Start workout".
2. Open the existing `nutrition/lookup` and `workouts/new` routes after the sheet has closed.
3. Pass the meal for the current hour to `nutrition/lookup` as `slot`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Closes before opening the route; the meal is right at each hour boundary and in a timezone other than the device's. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (one Should fix, stale choice after reopening, resolved with a regression test).
