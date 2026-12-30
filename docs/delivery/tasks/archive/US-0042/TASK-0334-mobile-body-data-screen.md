# TASK-0334: Mobile: body data screen

- **ID:** `TASK-0334`
- **Tracking Issue:** `#483`
- **Parent User Story:** `US-0042` (`#446`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0330`, `TASK-0331`
- **Size estimate:** `4 files / ~290 lines`
- **Planned PR:** 3/3

## Technical Objective

Add the screen where the user enters optional body data (AC-1 to AC-3).

Story: [US-0042](../../../../requirements/user-stories/US-0042-body-data-suggested-targets.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/features/us-0042-body-data.md` (ranges and texts); `apps/mobile/src/features/profile/profile-form.ts`; `apps/mobile/src/features/workouts/units.ts` (weight); `apps/mobile/src/features/profile/PreferencesSection.tsx`
- **Files to create / modify:** `apps/mobile/src/features/profile/BodyDataScreen.tsx` (new), `apps/mobile/src/features/profile/body-form.ts` (new), `apps/mobile/src/app/(app)/profile/body.tsx` (new), `apps/mobile/README.md`; tests `apps/mobile/src/features/profile/__tests__/BodyDataScreen.test.tsx` (new), `apps/mobile/src/features/profile/__tests__/body-form.test.ts` (new)
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Convert and validate values in `body-form.ts`, for both unit systems.
2. Build the form from existing fields and chips. Every field can be empty.
3. Say what the data is used for and that only the user sees it.
4. Show loading, saving, and API errors as on `Profile`.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover conversion both ways without drift, comma and point, limits, clearing a value, and a failed save that keeps what was typed.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (isolated reviewer, 0 blocking findings)
