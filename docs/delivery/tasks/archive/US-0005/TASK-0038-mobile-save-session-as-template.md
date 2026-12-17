# TASK-0038: Mobile Save as Template from an Existing Session

- **ID:** `TASK-0038`
- **Tracking Issue:** `#58`
- **Parent User Story:** `US-0005` (`#49`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0036`

## Technical Objective

Add `Save as template` to the session detail and the `from_session` source to the template editor (Sections 4.3 and 4.4 of [us-0005-workout-templates.md](../../../../designs/features/us-0005-workout-templates.md)). Covers `AC-7`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/src/app/(app)/workouts/[id].tsx`, `apps/mobile/src/app/(app)/workouts/templates/new.tsx`, `apps/mobile/src/features/workouts/TemplateEditor.tsx`, `apps/mobile/src/features/workouts/__tests__/templates-flow.test.tsx`, `docs/designs/features/us-0005-workout-templates.md` (Sections 4.3 and 4.4)
- **Files to create / modify:**
  - Modify `apps/mobile/src/app/(app)/workouts/[id].tsx` (secondary button under the summary card, read mode only)
  - Modify `apps/mobile/src/app/(app)/workouts/templates/new.tsx`
  - Modify `apps/mobile/src/features/workouts/TemplateEditor.tsx`
  - Create `apps/mobile/src/features/workouts/__tests__/save-as-template.test.tsx`
- **Files NOT to touch:** `apps/mobile/src/features/workouts/WorkoutEditor.tsx`, `apps/mobile/src/features/workouts/TemplatesPanel.tsx`, `apps/mobile/src/app/(app)/workouts/new.tsx`, `apps/mobile/src/app/(app)/workouts/templates/[id]/**`, and `apps/mobile/src/app/(app)/_layout.tsx` (`TASK-0037`, may run in parallel), `apps/api/**`, `packages/**`, `supabase/**`

## Execution Plan

1. Load the session in `templates/new` when `from_session` is present, with loading, retry, and not-found states.
2. Map performed values to fixed targets and propose the title cut to 80 characters and trimmed.
3. Add the button to the session detail.
4. Add tests.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:**
  - Exercises, order, and sets match the session, including an exercise that appears twice.
  - Weight, RPE, notes, and date are absent from the request; no request writes to the session.
  - A title longer than 80 characters is shortened.
  - Nothing is sent before `Save`; the button is hidden in edit mode.

## Security and Data Impact

- **Data / Auth / Storage:** `none` beyond authenticated reads and the existing create operation.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Consecutive blocks of the same exercise must stay separate: group by `entry_order`, not by exercise.
- **Rollback strategy:** Delete the new test and revert the modified files.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `clean` (no Must fix; 2 Should fix resolved; round 2 clean).
