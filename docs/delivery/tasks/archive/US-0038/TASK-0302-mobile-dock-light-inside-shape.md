# TASK-0302: Mobile: keep the dock light inside its shape

- **ID:** `TASK-0302`
- **Tracking Issue:** `#451`
- **Parent User Story:** `US-0038` (`#442`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0301`
- **Size estimate:** `1 files / ~40 lines`
- **Planned PR:** 1/1

## Technical Objective

The dock light stays inside the outline on every section and in both layouts, also when the window changes layout (AC-1, AC-2).

Story: [US-0038](../../../../requirements/user-stories/US-0038-clear-dock-buttons.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/DESIGN_SYSTEM.md` Section 9.1; `apps/mobile/src/ui/shell/Dock.tsx` (`Light` and styles)
- **Files to create / modify:** `apps/mobile/src/ui/shell/Dock.tsx`; tests `apps/mobile/src/ui/shell/__tests__/Dock.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. In the signed-in web app, reproduce the light over the icons by crossing `960px` on `Workouts`, `Nutrition`, and `Profile`. If it does not happen, stop and report before changing anything for AC-2.
2. Add a failing test for the confirmed cause, such as a leftover `left` after the change to the left layout.
3. Fix the cause, for example by giving `Light` a `key` per layout so that no animated style survives.
4. Shorten and center the light in its slot so the end sections stay on the straight part of the edge.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** The new test fails before the fix and passes after it. Checked in the browser on all four sections, in both layouts, and across `960px`.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (one `Should fix` resolved: `shortcut:` marker on the light length)

Deviations to assess:
- The light is a fixed `14px`. On a bottom pill narrower than about `338px`, or a left bar shorter than about `418px`, an end light starts slightly past the point where the edge begins to curve.
