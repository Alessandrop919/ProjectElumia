# TASK-0347: Mobile: choose the day in the Home header

- **ID:** `TASK-0347`
- **Tracking Issue:** `#496`
- **Parent User Story:** `US-0044` (`#448`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0326`, `TASK-0346`
- **Size estimate:** `2 files / ~160 lines`
- **Planned PR:** 2/2

## Technical Objective

Move the header of `Home` into its own component with arrows, calendar, and the logo that returns to today (AC-1, AC-2, AC-8).

Story: [US-0044](../../../../requirements/user-stories/US-0044-home-past-day.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/app/(app)/home/index.tsx`; `apps/mobile/src/ui/primitives/Logo.tsx`; `apps/mobile/src/ui/shell/QuickLogSheet.tsx` (`quickLogMoment`)
- **Files to create / modify:** `apps/mobile/src/features/home/HomeHeader.tsx` (new), `apps/mobile/src/app/(app)/home/index.tsx`; tests `apps/mobile/src/features/home/__tests__/HomeHeader.test.tsx` (new), `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Keep the chosen day in the state of the screen; no choice means today, also after midnight.
2. Make the logo a button named `Back to today` only on a past day. Add no visible text.
3. Disable the next arrow on today.
4. Fit date, arrows, logo, and avatar at `390px` with large text.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover arrows, calendar, logo on both kinds of day, midnight, and a return from another tab. The sections still show today until `TASK-0348` and `TASK-0349`, in the same PR.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS`
