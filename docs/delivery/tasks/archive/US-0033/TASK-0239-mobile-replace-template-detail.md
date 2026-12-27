# TASK-0239: Mobile: Replace template detail

- **ID:** `TASK-0239`
- **Tracking Issue:** `#356`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0228`
- **Size estimate:** `1 files / ~260 lines`
- **Planned PR:** 3/5, into `feat/frontend-overhaul`

## Technical Objective

Rebuild template detail with First Light: `Start`, `Edit`, `Duplicate`, and `Delete` as in `US-0005`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-3, AC-11, `apps/mobile/src/app/(app)/workouts/templates/[id]/index.tsx`, `apps/mobile/src/features/workouts/ExerciseArtwork.tsx`, `apps/mobile/src/ui/primitives/Dialog.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/workouts/templates/[id]/index.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Rebuild summary and exercise list.
2. Keep actions and their locks; confirm delete with `Dialog`.
3. Replace states.
4. Adapt `templates-flow.test.tsx` and `template-start.test.tsx`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Adapted tests pass. Record in this file every removed `testID` value, following the `testID` rule of the story (AC-13). Before the PR is merged, check the swapped screens at `390px` and desktop in `umbra` and `aphelion`.

### Removed `testID` values

Compared with the legacy detail screen.

- `template-delete-modal` and its card ids `-header`, `-code`, `-body`, `-corner-tl`, `-corner-br` (the `Dialog` uses `template-delete` and `-backdrop`, `-surface`).
- Card ids `-header`, `-code`, `-body`, `-corner-tl`, `-corner-br` of `template-detail-block-<n>`.
- `template-detail-thumb-<n>-bar` (artwork is drawn in `ink` only).
- `template-detail-load-error-message` (`template-detail-load-error` is now on the message wrapper of `LoadError`).

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** testID drift on removed wrappers.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (round 2). Round 1: the screen duplicated `useFocusLoad` (Should fix, resolved).

Deviations to assess:

- No sticky footer and no top-bar Delete (described in `us-0005-workout-templates.md` line 350): Start, Edit, Duplicate, and Delete sit in the `Screen` side area, after the list on phone.
- Loading uses `useFocusLoad`: the latest request wins, and an answer is no longer dropped on blur.
- Added an `EmptyState` for a template with no exercises; new summary and per-exercise texts in sentence case.
