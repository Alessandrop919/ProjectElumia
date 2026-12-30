# TASK-0342: Mobile: new session report page

- **ID:** `TASK-0342`
- **Tracking Issue:** `#491`
- **Parent User Story:** `US-0043` (`#447`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0340`, `TASK-0341`
- **Size estimate:** `2 files / ~220 lines`
- **Planned PR:** 2/2

## Technical Objective

Rebuild `SessionDetailView` with the overview and the exercise sections, and remove the set stars and the banner (AC-1, AC-2, AC-4, AC-8).

Story: [US-0043](../../../../requirements/user-stories/US-0043-session-report.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/workouts/SessionDetailView.tsx`; `apps/mobile/src/app/(app)/workouts/[id].tsx`; `docs/requirements/user-stories/US-0033-first-light-workouts.md` AC-4
- **Files to create / modify:** `apps/mobile/src/features/workouts/SessionDetailView.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `apps/mobile/src/features/workouts/__tests__/SessionDetailView.test.tsx`, `apps/mobile/src/features/workouts/__tests__/workouts-flow.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Put the overview first and one section per exercise under it. On wide screens keep the two columns. Pass an optional `loadHistory` down to the sections, so the design kit shows sample trends and never calls the API.
2. Remove the top `SetStars` and the record banner. `SetStars` stays for the history.
3. An exercise that appears twice stays two sections.
4. Keep notes, errors, and all actions with their `testID` values. List in the PR the ones removed with the banner and the stars.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover the order of the parts, no banner after a save with records, notes, and every action. Checked at `390px` and desktop.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings)
