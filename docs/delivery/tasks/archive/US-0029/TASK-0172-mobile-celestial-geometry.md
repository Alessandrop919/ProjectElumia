# TASK-0172: Mobile: Geometry: lit area, star, orbits, set and trend layout

- **ID:** `TASK-0172`
- **Tracking Issue:** `#268`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~200 lines`
- **Planned PR:** 5/7, into `feat/frontend-overhaul`

## Technical Objective

Geometry: lit area, star, orbits, set and trend layout. Values and behavior are those of DESIGN_SYSTEM.md Section 8.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 8
- **Files to create / modify:** `apps/mobile/src/ui/celestial/geometry.ts`, plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Write pure functions for the lit path, the four-point star, and points and arcs on an orbit.
2. Write the layout of set stars and of trend points.
3. Treat a missing target, a zero target, and values that are not finite as "no value".
4. Test the lit area by numeric integration of the path, at `0`, `1`, and at least nine values between.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Lit area = share; 0%, 100%, over target, no target; equal values; one item.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no findings; the three deviations below were accepted).

### Deviations to assess

- Set stars have no alternating vertical offset (the preview has one).
- The lit path is empty or full only at exactly 0 and 1 (the preview uses 0.001 and 0.999).
- A negative consumed value counts as share 0; negative target, weight or reps count as no value.
