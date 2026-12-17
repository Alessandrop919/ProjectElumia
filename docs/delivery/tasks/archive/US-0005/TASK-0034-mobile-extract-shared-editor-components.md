# TASK-0034: Extract Shared Exercise Card and Numeric Cell from WorkoutEditor (No Behavior Change)

- **ID:** `TASK-0034`
- **Tracking Issue:** `#54`
- **Parent User Story:** `US-0005` (`#49`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0033`, merge of PR #47

## Technical Objective

Prepare the template editor by extracting the exercise card and the numeric cell from `WorkoutEditor` (Section 4.3 of [us-0005-workout-templates.md](../../../../designs/features/us-0005-workout-templates.md)). Pure refactor, covering the session regression part of `AC-16`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/README.md`, `apps/mobile/src/features/workouts/WorkoutEditor.tsx`, `apps/mobile/src/features/workouts/__tests__/workouts-flow.test.tsx`, `docs/designs/DESIGN_SYSTEM.md`, `docs/designs/features/us-0005-workout-templates.md` (Section 4.3)
- **Files to create / modify:**
  - Create `apps/mobile/src/features/workouts/ExerciseBlockCard.tsx` (header, reorder and remove controls, thumbnail)
  - Create `apps/mobile/src/features/workouts/NumericCell.tsx`
  - Modify `apps/mobile/src/features/workouts/WorkoutEditor.tsx`
- **Files NOT to touch:** `apps/mobile/src/features/workouts/__tests__/**`, `apps/mobile/src/app/**`, `apps/api/**`, `packages/**`, `supabase/**`

## Execution Plan

1. Confirm that PR #47 is merged and included in the working branch.
2. Extract both components, preserving test IDs, accessibility labels, and styles.
3. Use them in `WorkoutEditor`.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:**
  - All existing mobile tests pass with no test file changed.
  - No test ID or accessibility label changes.

## Security and Data Impact

- **Data / Auth / Storage:** `none`
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** PR #47 edits the same file: starting before its merge causes conflicts.
- **Rollback strategy:** Delete the two new files and revert `WorkoutEditor.tsx`.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (no Must fix or Should fix findings).
