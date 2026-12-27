# TASK-0235: Mobile: Move the template form model out of TemplateEditor

- **ID:** `TASK-0235`
- **Tracking Issue:** `#352`
- **Parent User Story:** `US-0033` (`#342`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0226`
- **Size estimate:** `2 files / ~260 lines`
- **Planned PR:** 2/5, into `feat/frontend-overhaul`

## Technical Objective

Move template draft types, parsing, and validation into `template-form.ts` with no behavior change.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0033](../../../../requirements/user-stories/US-0033-first-light-workouts.md) AC-7, `apps/mobile/src/features/workouts/TemplateEditor.tsx`
- **Files to create / modify:** `apps/mobile/src/features/workouts/template-form.ts`, `apps/mobile/src/features/workouts/TemplateEditor.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/**`, `apps/mobile/src/features/workouts/units.ts`, API, schema, and packages

## Execution Plan

1. Move pure types and functions.
2. Import them back into `TemplateEditor`.
3. Add boundary tests: 80 characters, 100 sets per exercise, 200 sets per template.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Existing template tests pass unchanged; new boundary tests pass.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Silent behavior drift while moving.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (no findings).
