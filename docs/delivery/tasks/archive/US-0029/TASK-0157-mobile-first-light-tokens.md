# TASK-0157: Mobile: Tokens: 10 palettes, spectrum, derived colors, space, radii

- **ID:** `TASK-0157`
- **Tracking Issue:** `#253`
- **Parent User Story:** `US-0029` (`#249`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `4 files / ~280 lines`
- **Planned PR:** 2/7, into `feat/frontend-overhaul`

## Technical Objective

Tokens: 10 palettes, spectrum, derived colors, space, radii. Values and behavior are those of DESIGN_SYSTEM.md Sections 2, 3, 5, and 10.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Sections 2, 3, 5, and 10, `apps/mobile/src/features/theme/tokens.ts` (theme IDs)
- **Files to create / modify:** `apps/mobile/src/ui/tokens/{palettes,derived,scales,index}.ts`, plus one test file beside the code (`__tests__/`)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Copy the ten palettes and the spectrum from the design system, typed by the existing theme ID types.
2. Compute the derived colors from ink and scheme.
3. Add spacing, radius, control height, and breakpoint scales.
4. Test contrast on the solid surfaces, along the sky gradient in at least 20 steps per segment, on `glass`, on `pressed`, and between each moon and its outline.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** AA contrast on 10 themes, every API theme ID covered.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none known.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS`, no findings.
- Deviations to assess: `docs/designs/DESIGN_SYSTEM.md` Section 10 (outside the File Scope) gained one sentence on `pressed` over `glass`, approved by the user on 2026-12-25 after `europa` and `kepler` measured 4.33:1 and 4.38:1 with the two stacked.
