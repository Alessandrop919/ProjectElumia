# TASK-0187: Mobile: Screen structure and sky behind the dock

- **ID:** `TASK-0187`
- **Tracking Issue:** `#291`
- **Parent User Story:** `US-0030` (`#288`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0185`
- **Size estimate:** `3 files / ~170 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Build `Screen`, the structure of every First Light screen, and let the dock continue its sky in the space it reserves.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Sections 2.1, 5, 7 (Screen), and 9.1, `apps/mobile/src/ui/shell/Dock.tsx`, `apps/mobile/src/ui/celestial/Sky.tsx`
- **Files to create / modify:** `apps/mobile/src/ui/shell/Screen.tsx`, `apps/mobile/src/ui/shell/Dock.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus tests beside the code
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Build `Screen` with its own opaque `Sky`, safe areas, keyboard avoidance, and one vertical scroll. The dock already reserves its space, so `Screen` adds none for it.
2. Lay out `children` in one column up to `560` wide with margin `20`. From `960px`, with an optional `side` content, use two columns `1.35 : 1` up to `1240` with margin `48`; below it, `side` follows `children`. Without `side`, keep one column.
3. Add an optional `sky` prop to `Dock`, off by default. When on, the reserved space shows `horizon` at the bottom (the gradient ends with it) or a `Sky` on the left.
4. Leave `app/(app)/_layout.tsx` as it is: `TASK-0195` turns `sky` on for `Home`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover widths `959`, `960`, and `961`, with and without `side`, and `Dock` with and without `sky` in both layouts. Existing dock tests pass unchanged.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a visible band between screen and dock; checked in the browser when `Home` moves.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; one Should fix, star density behind the left dock, resolved).

Assessed deviations:

- The hide rules of the dock moved to an exported `dockHidden`, reused by `Screen`.
- Values the design system does not give: gap `16` between stacked items, `32` between columns, vertical padding `24`.
