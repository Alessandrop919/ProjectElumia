# TASK-0308: Mobile: animate the change of exercise order

- **ID:** `TASK-0308`
- **Tracking Issue:** `#457`
- **Parent User Story:** `US-0039` (`#443`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0301`, `TASK-0305`, `TASK-0306`, `TASK-0307`
- **Size estimate:** `4 files / ~150 lines`
- **Planned PR:** 1/1

## Technical Objective

A shared wrapper makes two exercises slide to each other's place and highlights the moved one (AC-7), in the three editors.

Story: [US-0039](../../../../requirements/user-stories/US-0039-collapsible-exercise-editing.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/DESIGN_SYSTEM.md` Section 6; `apps/mobile/src/ui/motion.ts`; `apps/mobile/src/features/workouts/workout-form.ts` (`moveBlock`)
- **Files to create / modify:** `apps/mobile/src/features/workouts/ReorderItem.tsx` (new), `apps/mobile/src/features/workouts/WorkoutEditorView.tsx`, `apps/mobile/src/features/workouts/LiveWorkoutView.tsx`, `apps/mobile/src/features/workouts/TemplateEditorView.tsx`; tests `apps/mobile/src/features/workouts/__tests__/ReorderItem.test.tsx` (new), `apps/mobile/src/features/workouts/__tests__/WorkoutEditorView.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Build `ReorderItem` on the layout transitions of the installed `react-native-reanimated`, with the timing of `src/ui/motion.ts` and no motion when it is reduced.
2. Highlight the moved exercise for a moment, then return to rest.
3. Wrap the exercises of the three editors, keyed by `localId`. Collapsing must not start the slide.
4. Keep the focus on the pressed arrow and announce the new position.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover the new order, the highlight that ends, and reduced motion. The slide is checked in the browser; report truthfully that Android and iOS were not checked if so.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Layout transitions behave differently on web and native: stop and report if the slide does not work on one of them.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` after resolved findings (move tests in two editors; repeat moves made a card jump on web; rest timer spacing).
- Browser check (web): slide, highlight, keyboard focus and rest timer pass. Reduced motion, Android and iOS were not checked.
- Beyond the File Scope: tests in `LiveWorkoutView.test.tsx` and `TemplateEditorView.test.tsx`.
