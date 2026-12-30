# TASK-0351: Mobile: more icons from Lucide

- **ID:** `TASK-0351`
- **Tracking Issue:** `#500`
- **Parent User Story:** `US-0045` (`#449`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0350`
- **Size estimate:** `2 files / ~90 lines`
- **Planned PR:** 1/3

## Technical Objective

Add the 20 to 30 icons the screens need to the existing set, with the Lucide licence (AC-1).

Story: [US-0045](../../../../requirements/user-stories/US-0045-symbols-figures-dock.md).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/ui/primitives/Icon.tsx`; `docs/designs/DESIGN_SYSTEM.md` Section 7
- **Files to create / modify:** `apps/mobile/src/ui/primitives/Icon.tsx`, `apps/mobile/assets/icons/Lucide-LICENSE.txt` (new); tests `apps/mobile/src/ui/primitives/__tests__/Icon.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, `packages/`, `docs/`

## Execution Plan

1. Choose from Lucide an icon for each of: duration, calories, volume, distance, sets, exercises, RPE, protein, carbohydrates, fat, online food, custom food, edit, delete, duplicate, save as meal or template, calendar, targets, steps, sleep, score, history, body data, integrations, email, password. Take Tabler (MIT) only for a missing subject, with its licence.
2. Copy the paths, turning circles and lines into one path. Install nothing.
3. Compare them with the current icons in the design kit, at 16, 22, and 24.

## Verification and Test Plan

- **Commands to run:** from the repository root: `pnpm --filter @elumia/api-client run build`, `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover valid paths and unique names. The licence text is complete, and no package is added.

## Security and Data Impact

- **Data / Auth / Storage:** none
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none beyond the regressions the tests cover.
- **Rollback strategy:** revert the commit of this task and of the tasks that depend on it.

## Review

- [x] Independent review verdict: `PASS` (round 1; 0 findings)
