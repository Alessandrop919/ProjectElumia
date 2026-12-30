# TASK-0352: Mobile: figures of the four meals

- **ID:** `TASK-0352`
- **Tracking Issue:** `#501`
- **Parent User Story:** `US-0045` (`#449`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0350`
- **Size estimate:** `4 files / ~280 lines`
- **Planned PR:** 1/3

## Technical Objective

Draw one Hairline figure for breakfast, lunch, dinner, and snacks as static SVG (AC-2).

Story: [US-0045](../../../../requirements/user-stories/US-0045-symbols-figures-dock.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/DESIGN_SYSTEM.md` (figure rules of `TASK-0350`); `apps/mobile/src/ui/primitives/EmptyState.tsx` (projection and drawing); `apps/mobile/src/ui/kit/KitScreen.tsx` (sections)
- **Files to create / modify:** `apps/mobile/src/ui/figures/projection.ts` (new), `apps/mobile/src/ui/figures/MealFigure.tsx` (new), `apps/mobile/src/ui/primitives/EmptyState.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `apps/mobile/src/ui/figures/__tests__/MealFigure.test.tsx` (new), `apps/mobile/src/ui/primitives/__tests__/EmptyState.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Design each figure with the `hairline-create` skill when the harness has it, then rebuild its rest pose as paths.
2. Move the projection helpers out of `EmptyState.tsx` into `projection.ts`, unchanged, and use them in both.
3. Add the four figures to the design kit, at each size and in a dark and a light theme.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover one figure per meal and the hidden or named state. The user can compare them in the kit.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (round 1; 0 blocking findings, 2 non-blocking Nice to have noted in Issue #501)
