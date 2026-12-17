# TASK-0035: Mobile Template Editor (New, Edit, Duplicate) and Template Detail with Delete

- **ID:** `TASK-0035`
- **Tracking Issue:** `#55`
- **Parent User Story:** `US-0005` (`#49`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0034`

## Technical Objective

Implement the template editor, its create, edit, and duplicate routes, and the template detail (Sections 4.1, 4.3, and 4.4 of [us-0005-workout-templates.md](../../../../designs/features/us-0005-workout-templates.md)). Covers the client side of `AC-2` to `AC-5`, `AC-6`, and `AC-9` except `Start`, which `TASK-0037` adds with its route.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/src/app/(app)/workouts/new.tsx`, `apps/mobile/src/app/(app)/workouts/[id].tsx`, `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/features/workouts/WorkoutEditor.tsx`, `apps/mobile/src/features/workouts/ExercisePickerModal.tsx`, `apps/mobile/src/features/workouts/ConfirmModal.tsx`, `apps/mobile/src/features/workouts/units.ts`, `apps/mobile/src/components/ErrorBanner.tsx`, `docs/designs/DESIGN_SYSTEM.md`, `docs/designs/features/us-0005-workout-templates.md` (Sections 2.2, 4.1, 4.3, and 4.4)
- **Files to create / modify:**
  - Create `apps/mobile/src/features/workouts/TemplateEditor.tsx`
  - Create `apps/mobile/src/app/(app)/workouts/templates/new.tsx` (empty and `?from_template=`)
  - Create `apps/mobile/src/app/(app)/workouts/templates/[id]/index.tsx`
  - Create `apps/mobile/src/app/(app)/workouts/templates/[id]/edit.tsx`
  - Create `apps/mobile/src/features/workouts/__tests__/templates-flow.test.tsx`
  - Modify `apps/mobile/src/app/(app)/_layout.tsx` (hide the dock on the `edit` leaf)
- **Files NOT to touch:** `apps/mobile/src/app/(app)/workouts/index.tsx`, `apps/mobile/src/app/(app)/workouts/new.tsx`, `apps/mobile/src/app/(app)/workouts/[id].tsx`, `apps/mobile/src/features/workouts/WorkoutEditor.tsx`, `apps/mobile/src/features/workouts/open-history.ts`, `apps/api/**`, `packages/**`, `supabase/**`

## Execution Plan

1. Build `TemplateEditor` on the shared components, with client validation mirroring Section 2.2, previous-target copy on `+ Add Set`, and original-value tracking for distances.
2. Add the `new` and `edit` routes with the discard guard, including Android hardware back, and the navigation after saving described in Section 4.3.
3. Add duplication with the first free name, shortened so that the suffix fits in 80 characters.
4. Add the detail with `Edit`, `Duplicate`, and `Delete` with confirmation. After deletion, return to `/(app)/workouts` with `view=templates`.
5. Add flow tests.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:**
  - Create, edit, reorder, and remove work; a new set copies the previous target.
  - Boundaries: 100 sets per exercise and 200 in total accepted, one more rejected; maximum below minimum shows an inline error; a fixed target is accepted with an empty `MAX`.
  - `409`, `422`, and network errors preserve the form.
  - The duplicate name skips taken names ignoring case, and fits in 80 characters; nothing is sent before `Save`.
  - Deletion requires confirmation; the discard guard covers Back.
  - An untouched imperial distance sends the original `km` value.

## Security and Data Impact

- **Data / Auth / Storage:** Consumes the authenticated client; the API remains the validation authority.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** These screens have no entry point until `TASK-0036`; verify them by direct URL.
- **Rollback strategy:** Delete the new files and revert `_layout.tsx`.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` after one fix round (two Should fix resolved).
