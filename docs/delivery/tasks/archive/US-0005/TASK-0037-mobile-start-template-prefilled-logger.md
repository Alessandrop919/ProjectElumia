# TASK-0037: Mobile Start Template: Pre-filled Logger, Target Hints, Suggested Weights & Missing-Weight Warning

- **ID:** `TASK-0037`
- **Tracking Issue:** `#57`
- **Parent User Story:** `US-0005` (`#49`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0036`

## Technical Objective

Let users start a template in the pre-filled logger (Section 4.5 of [us-0005-workout-templates.md](../../../../designs/features/us-0005-workout-templates.md)) and add the `Start` actions to the list and the detail. Covers `AC-10` to `AC-13`, the `Start` part of `AC-8` and `AC-9`, the client side of `AC-14`, and `+ Log Workout` in `AC-16`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/src/app/(app)/workouts/new.tsx`, `apps/mobile/src/app/(app)/workouts/templates/[id]/index.tsx`, `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/features/workouts/WorkoutEditor.tsx`, `apps/mobile/src/features/workouts/NumericCell.tsx`, `apps/mobile/src/features/workouts/TemplatesPanel.tsx`, `apps/mobile/src/features/workouts/units.ts`, `apps/mobile/src/features/workouts/__tests__/workouts-flow.test.tsx`, `docs/designs/DESIGN_SYSTEM.md`, `docs/designs/features/us-0005-workout-templates.md` (Sections 4.1, 4.4, 4.5, and 6)
- **Files to create / modify:**
  - Create `apps/mobile/src/features/workouts/WorkoutLogger.tsx`
  - Create `apps/mobile/src/app/(app)/workouts/templates/[id]/start.tsx`
  - Create `apps/mobile/src/features/workouts/__tests__/template-start.test.tsx`
  - Modify `apps/mobile/src/app/(app)/workouts/new.tsx`
  - Modify `apps/mobile/src/app/(app)/workouts/templates/[id]/index.tsx` (`Start` action)
  - Modify `apps/mobile/src/features/workouts/TemplatesPanel.tsx` (`Start` action)
  - Modify `apps/mobile/src/features/workouts/WorkoutEditor.tsx`
  - Modify `apps/mobile/src/app/(app)/_layout.tsx` (hide the dock on the `start` leaf)
- **Files NOT to touch:** `apps/mobile/src/app/(app)/workouts/[id].tsx`, `apps/mobile/src/app/(app)/workouts/templates/new.tsx`, and `apps/mobile/src/features/workouts/TemplateEditor.tsx` (`TASK-0038`, may run in parallel), `apps/mobile/src/features/workouts/__tests__/workouts-flow.test.tsx`, `apps/api/**`, `packages/**`, `supabase/**`

## Execution Plan

1. Move the body of `new.tsx` into `WorkoutLogger`; the `new` route renders it empty.
2. Add the `start` route with loading, retry, and not-found states.
3. Let `WorkoutEditor` build its initial rows from an optional template, following the table in Section 4.5, and send original values for untouched fields.
4. Add the missing-weight warning, in this flow only.
5. Send `template_id` on save and add the `Start` actions.
6. Add tests.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:**
  - Starting sends no write request; leaving an untouched form needs no confirmation.
  - Repetitions are empty with the target (`5`, `8-12`) as a hint and in the accessibility label; saving with an empty repetition or duration shows an inline error.
  - An untouched imperial suggestion sends the original `kg` value (`100`, not `100.02`).
  - The warning appears for an empty or zero weight, not for `bodyweight` or `none`, also covers exercises added later, and does not block saving.
  - `+ Log Workout` opens an empty logger after a template was started; existing session tests pass unmodified.

## Security and Data Impact

- **Data / Auth / Storage:** Sends the origin reference; ownership is enforced by the API and the database.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Extending original-value tracking to create mode could affect the empty logger.
- **Rollback strategy:** Delete the new files and revert the modified ones.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `clean` (no Must fix; 2 Should fix resolved; round 2 clean).
