# TASK-0198: Mobile: Briefing score section

- **ID:** `TASK-0198`
- **Tracking Issue:** `#306`
- **Parent User Story:** `US-0031` (`#303`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0197`
- **Size estimate:** `2 files / ~170 lines`
- **Planned PR:** 1/2, into `feat/frontend-overhaul`

## Technical Objective

Build the section with the weekly score, its change, and the pillar weights, or the week without a score. It receives ready-made data and makes no request.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0031](../../../../requirements/user-stories/US-0031-first-light-weekly-briefing.md) AC-3, AC-4, [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 4, `apps/mobile/src/features/observatory/WeeklyBriefingView.tsx` (formula and empty week), `apps/mobile/src/features/observatory/week-text.ts`
- **Files to create / modify:** `apps/mobile/src/features/observatory/ScoreSection.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx` (one new section), plus tests beside the code
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`, and every screen

## Execution Plan

1. Show the score in the `hero` role, with the change when there is one.
2. Show the weight sent by the API for each pillar with a score.
3. Without a score, say that there is no data; on the current week, add `Log workout` and `Log food` as callbacks.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Score `0` and `100`, no score, no previous week, one, two, and three active pillars, empty current week and empty past week.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a missing score shown as `0`.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (no findings).
