# TASK-0336: Mobile: suggested targets

- **ID:** `TASK-0336`
- **Tracking Issue:** `#485`
- **Parent User Story:** `US-0042` (`#446`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0333`, `TASK-0335`
- **Size estimate:** `2 files / ~170 lines`
- **Planned PR:** 3/3

## Technical Objective

Show the suggestion on the targets screen and let the user apply it (AC-5 to AC-8).

Story: [US-0042](../../../../requirements/user-stories/US-0042-body-data-suggested-targets.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `docs/designs/features/us-0042-body-data.md` (texts); `apps/mobile/src/app/(app)/nutrition/targets.tsx`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/SuggestedTargets.tsx` (new), `apps/mobile/src/app/(app)/nutrition/targets.tsx`; tests `apps/mobile/src/features/nutrition/__tests__/SuggestedTargets.test.tsx` (new), `apps/mobile/src/features/nutrition/__tests__/targets-and-home-card.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Show the four values, how they were computed, and the note on estimates.
2. `Apply` fills the form; the user still saves.
3. With missing data, name the fields and link to the screen. Under 18, say that no suggestion is available.
4. A failed request never blocks typing targets by hand.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover the three results, apply without save, and a failed request.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (isolated reviewer, 0 blocking findings; 1 Nice to have)
