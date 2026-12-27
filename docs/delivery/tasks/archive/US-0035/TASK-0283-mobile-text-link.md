# TASK-0283: Mobile: TextLink primitive

- **ID:** `TASK-0283`
- **Tracking Issue:** `#415`
- **Parent User Story:** `US-0035` (`#412`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0281`
- **Size estimate:** `2 files / ~70 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Add an underlined link with a `44` target and a focus ring (AC-8).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7; `apps/mobile/src/ui/primitives/states.ts`
- **Files to create / modify:** `apps/mobile/src/ui/primitives/TextLink.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `TextLink.test.tsx`, `KitScreen.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, routes and API contracts

## Execution Plan

1. Write the primitive; it works as the child of `Link asChild`.
2. Show it in the kit and test it.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Role `link`, underline, target at least `44 × 44`, focus ring on keyboard focus, press calls the handler. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** low; no data, route, or contract change.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; added the pressed and disabled states).
