# TASK-0282: Mobile: FormError primitive

- **ID:** `TASK-0282`
- **Tracking Issue:** `#414`
- **Parent User Story:** `US-0035` (`#412`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0281`
- **Size estimate:** `2 files / ~80 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Add one announced sentence for an error of the whole form, with an optional `Dismiss`, gone without a message (AC-1, AC-7).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) Section 7; `apps/mobile/src/ui/primitives/LoadError.tsx`
- **Files to create / modify:** `apps/mobile/src/ui/primitives/FormError.tsx`, `apps/mobile/src/ui/kit/KitScreen.tsx`; tests `FormError.test.tsx`, `KitScreen.test.tsx`
- **Files NOT to touch:** `apps/api/`, `supabase/`, routes and API contracts

## Execution Plan

1. Write the primitive, with the same live region as `LoadError`.
2. Show it in the kit and test it.

## Constraints

- `testID` goes on the message; the live region adds `-region`, the button `-dismiss`.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** The message is in `dangerText` and announced; without a message nothing takes space; `Dismiss` shows only with a handler. An existing test case is deleted only with a written reason.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** low; no data, route, or contract change.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; the dismiss testID is now asserted).
