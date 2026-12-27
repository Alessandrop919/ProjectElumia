# TASK-0193: Mobile: Home workout section

- **ID:** `TASK-0193`
- **Tracking Issue:** `#297`
- **Parent User Story:** `US-0030` (`#288`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0189`
- **Size estimate:** `3 files / ~210 lines`
- **Planned PR:** 2/3, into `feat/frontend-overhaul`

## Technical Objective

Build the next workout section and the rule that picks the template. It receives ready-made data and makes no request.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0030](../../../../requirements/user-stories/US-0030-first-light-home.md) AC-6, AC-7, AC-10, `apps/mobile/src/ui/celestial/SetStars.tsx`, `apps/mobile/src/features/workouts/units.ts`
- **Files to create / modify:** `apps/mobile/src/features/home/WorkoutSection.tsx`, `apps/mobile/src/features/home/next-template.ts`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus tests beside the code
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Write the rule: oldest `last_used_at`; if none was used, the one created first.
2. Decide "today" with the date in `profiles.timezone`.
3. Draw the states next, done today, and no template. Stars show the number of sets only.
4. Add skeleton and load error.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Used and unused templates mixed, none used, ties, no template, sessions just before and after midnight in a zone other than the device, loading, error.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** day boundary in the profile timezone.
- **Rollback strategy:** revert the task commit.

## Review

Deviations to assess: the kit header list test gained entries; ties go to the oldest `created_at`, then lower `id`; only used templates compete when used and unused are mixed (PHASE-3-PLAN.md); "today" reuses `quickLogMoment` from `ui/shell/QuickLogSheet.tsx`; some texts are not fixed by the story; with the summary failed and no data the next template is still proposed.

Nice to have left open: `next-template.ts` imports `quickLogMoment` from a UI component.

For TASK-0195: pass the templates request error/retry here (the summary error belongs to the week section); pass `error={null}` on 401; refresh `now` on focus reload; `home-history-button` has no equivalent; a future-dated session would hide one done today.

- [x] Independent review verdict: `PASS`.
