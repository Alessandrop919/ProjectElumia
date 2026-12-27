# TASK-0184: Mobile: Active workout pill (display only)

- **ID:** `TASK-0184`
- **Tracking Issue:** `#280`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0160, TASK-0162`
- **Size estimate:** `2 files / ~150 lines`
- **Planned PR:** 7/7, into `feat/frontend-overhaul`

## Technical Objective

Build the component: active workout pill (display only). Values and behavior are those of DESIGN_SYSTEM.md Section 9.2.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 9.2
- **Files to create / modify:** `apps/mobile/src/ui/shell/ActiveWorkoutPill.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Draw the ring, name, sets done, and time from props only.
2. Show rest while it runs, otherwise elapsed time.
3. Expose it as one button with a full text equivalent.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Rest and elapsed formats, `0` rest. The kit section is compared with the approved preview at `390px` and on desktop, dark and light.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no findings).
