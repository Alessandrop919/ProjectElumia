# TASK-0277: Mobile: trend chart texts and vertical margin

- **ID:** `TASK-0277`
- **Tracking Issue:** `#407`
- **Parent User Story:** `US-0008` (`#251`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0276`
- **Size estimate:** `3 files / ~80 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

Let each point of `ExerciseTrend` bring its own text, unit, and optional detail, and let the caller set the vertical margin (AC-3, AC-5, AC-6, AC-10).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 8.4
- **Files to create / modify:** `apps/mobile/src/ui/celestial/ExerciseTrend.tsx`, `apps/mobile/src/ui/celestial/geometry.ts`, `apps/mobile/src/ui/kit/KitScreen.tsx`; adapted tests `ExerciseTrend.test.tsx`, `geometry.test.ts`, `KitScreen.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, every screen

## Execution Plan

1. Change `TrendPoint` and remove the `unit` prop of the chart.
2. Compose the reading and the screen reader text.
3. Add the margin to `trendLayout` and to the chart.
4. Update the kit samples, with a duration and a detail, and the tests.

## Constraints

- `TrendPoint` becomes `id`, `value` (position only), `text`, `unit` (empty for a duration), `date`, `detail?`, `record?`. The `unit` prop of the chart goes away: only the kit and the tests use it.
- Reading: `80 kg`, then `18 December · 6 reps · personal record`. Screen reader: `18 December, 80 kg, 6 reps, personal record`.
- `trendLayout` takes the margin as a parameter. A margin above zero also keeps equal values at mid height.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** A duration reads `25:00` with no unit or trailing space; a detail is shown and announced; equal values and one point stay at mid height; the margin changes the drawn height as expected. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** the chart is shown only in the kit, so no screen changes.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no `Must fix` or `Should fix`).
