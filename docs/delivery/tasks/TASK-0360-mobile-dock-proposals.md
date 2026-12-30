# TASK-0360: Mobile: three dock proposals in the design kit

- **ID:** `TASK-0360`
- **Tracking Issue:** `#509`
- **Parent User Story:** `US-0045` (`#449`)
- **Status:** `In Review`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0302`, `TASK-0354`
- **Size estimate:** `2 files / ~280 lines`
- **Planned PR:** 3/3

## Technical Objective

Show three docks in the design kit so the user can choose one (AC-6). Then stop for the choice.

Story: [US-0045](../../requirements/user-stories/US-0045-symbols-figures-dock.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0045](../../requirements/user-stories/US-0045-symbols-figures-dock.md) AC-6; `apps/mobile/src/ui/shell/Dock.tsx`; `docs/designs/DESIGN_SYSTEM.md` Section 9.1; `apps/mobile/src/ui/kit/KitScreen.tsx` (Dock section)
- **Files to create / modify:** `apps/mobile/src/ui/kit/DockProposals.tsx` (new), `apps/mobile/src/ui/kit/KitScreen.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Build A, B, and C with the same props and sections as the current dock, in both layouts.
2. Let the user press the sections and see each active state.
3. Send the user pictures on phone and desktop, in a dark and a light theme, with the strong and weak points of each.
4. Do not change the real dock.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** The three proposals open in the kit without errors and keep `44px` targets. No tests are added: the file is removed by `TASK-0361`.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings)
- Deviations to assess: `DockProposals.tsx` is about 415 lines against the estimate of 280; proposal C in the left layout is a bar on the left edge; the `sky` prop is not drawn in the proposals.
