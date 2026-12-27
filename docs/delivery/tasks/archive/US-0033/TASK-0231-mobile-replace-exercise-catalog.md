# TASK-0231: Mobile: Replace the exercise catalog screen

- **ID:** `TASK-0231`
- **Tracking Issue:** `#348`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0228, TASK-0229`
- **Size estimate:** `1 files / ~290 lines`
- **Planned PR:** 2/5, into `feat/frontend-overhaul`

## Technical Objective

Rebuild `workouts/exercises` with First Light, using `CustomExerciseSheet` and `Dialog` for delete confirmation.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-8, AC-11, AC-12, `apps/mobile/src/app/(app)/workouts/exercises.tsx`, `apps/mobile/src/features/workouts/CustomExerciseSheet.tsx`, `apps/mobile/src/features/workouts/ExerciseArtwork.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/workouts/exercises.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Rebuild search, muscle group sections, and rows.
2. Keep custom edit and delete, the in-use and `409` rules, and insights navigation.
3. Replace states with `Skeleton`, `LoadError`, and `EmptyState`.
4. Adapt `workouts-catalog-history.test.tsx` (catalog) and `exercise-insights-entry-points.test.tsx`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Adapted tests pass; no import from `@/components` or `@/features/theme/tokens`. Record in this file every removed `testID` value, following the `testID` rule of the story (AC-13).

- **From TASK-0229:** keep passing `CustomExerciseSheet` the last `exercise` and toggle only `visible`. Removed `testID` values: `exercise-form-error-message`, `exercise-form-error-dismiss`, and the `SelectField` `-label` and `-option-<value>` ids (chips are `<id>-<value>`).

### Removed `testID` values

- `exercise-catalog-screen-dot-matrix`.
- `catalog-thumb-<slug|id>-bar` (artwork is drawn in `ink` only).
- `catalog-load-error-message`, `catalog-delete-error-message`, `catalog-delete-error-dismiss`.
- `exercise-delete-modal` and its card ids `-header`, `-code`, `-body`, `-corner-tl`, `-corner-br` (the `Dialog` uses `exercise-delete` and `exercise-delete-surface`).
- From the form: the `exercise-form` card ids `-header`, `-code`, `-telemetry`, `-body`, `-corner-tl`, `-corner-br`; `exercise-form-error-message`, `exercise-form-error-dismiss`; `exercise-form-muscle-group` and `exercise-form-equipment` select ids `-label`, `-code`, `-menu`, `-search`, `-empty`, `-option-<value>`.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** testID drift on removed Observatory wrappers.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (round 2; resolved: delete error now shown only after the reload).
