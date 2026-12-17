# TASK-0036: Mobile History | Templates Selector, Templates List, History Navigation & Catalog Copy

- **ID:** `TASK-0036`
- **Tracking Issue:** `#56`
- **Parent User Story:** `US-0005` (`#49`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0035`

## Technical Objective

Add the `History | Templates` selector and the templates list, keep History navigation correct, and update the catalog copy (Sections 4.1, 4.2, and 4.6 of [us-0005-workout-templates.md](../../../../designs/features/us-0005-workout-templates.md)). Covers `AC-8` except `Start`, which `TASK-0037` adds with its route, the app explanation in `AC-15`, and History navigation in `AC-16`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/src/app/(app)/workouts/_layout.tsx`, `apps/mobile/src/app/(app)/workouts/index.tsx`, `apps/mobile/src/app/(app)/workouts/[id].tsx`, `apps/mobile/src/app/(app)/workouts/exercises.tsx`, `apps/mobile/src/features/workouts/open-history.ts`, `apps/mobile/src/app/(app)/home.tsx`, `apps/mobile/src/components/SegmentedControl.tsx`, `apps/mobile/src/features/workouts/__tests__/history-navigation.test.tsx`, `apps/mobile/src/features/workouts/__tests__/workouts-catalog-history.test.tsx`, `docs/designs/DESIGN_SYSTEM.md`, `docs/designs/features/us-0005-workout-templates.md` (Sections 4.1, 4.2, 4.6, and 6)
- **Files to create / modify:**
  - Create `apps/mobile/src/features/workouts/HistoryPanel.tsx`
  - Create `apps/mobile/src/features/workouts/TemplatesPanel.tsx`
  - Create `apps/mobile/src/features/workouts/__tests__/templates-list.test.tsx`
  - Modify `apps/mobile/src/app/(app)/workouts/index.tsx`
  - Modify `apps/mobile/src/app/(app)/workouts/[id].tsx` (only the back action, with `view=history`)
  - Modify `apps/mobile/src/app/(app)/workouts/exercises.tsx` (only the two messages of Section 4.6)
  - Modify `apps/mobile/src/features/workouts/open-history.ts`
  - Modify `apps/mobile/src/features/workouts/__tests__/history-navigation.test.tsx`
  - Modify `apps/mobile/src/features/workouts/__tests__/workouts-catalog-history.test.tsx` and `apps/mobile/src/features/workouts/__tests__/workouts-flow.test.tsx` (only assertions on the `/(app)/workouts` URL)
  - Modify `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx` (same limit)
- **Files NOT to touch:** `apps/mobile/src/app/(app)/home.tsx`, `apps/mobile/src/app/(app)/workouts/new.tsx`, `apps/mobile/src/app/(app)/workouts/templates/**`, `apps/mobile/src/features/workouts/WorkoutEditor.tsx`, `apps/mobile/src/features/workouts/TemplateEditor.tsx`, `apps/api/**`, `packages/**`, `supabase/**`

## Execution Plan

1. Move the current History body unchanged into `HistoryPanel`; the index keeps the header and the selector driven by `?view=`.
2. Build `TemplatesPanel`: reload on focus, cards, `+ New Template`, and loading, empty, and retryable error states.
3. Pass `view=history` from `openHistory` and the session detail. Add the second `navigate` after `dismissAll()`, and make `templates/[id]/index` dismissible.
4. Update the catalog copy.
5. Extend the real-router test and add the list tests.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:**
  - With the real router, `History` from `Home` while `Templates` is selected shows `view=history`, alone and with a template detail, session detail, or catalog above the index.
  - An open template editor is kept as a draft under History.
  - The list keeps the server order and shows name, exercises, set count, and last use or `Never used`.
  - Existing History tests pass, changing only URL assertions.

## Security and Data Impact

- **Data / Auth / Storage:** `none` beyond authenticated reads.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** The second `navigate` after `dismissAll()` is inferred from the router source. If the real-router test disproves it, stop and report instead of working around it.
- **Rollback strategy:** Delete the new files and revert the modified ones.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` after one fix round (one Should fix resolved).
