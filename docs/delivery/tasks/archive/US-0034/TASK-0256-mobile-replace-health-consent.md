# TASK-0256: Mobile: replace the health data consent screen

- **ID:** `TASK-0256`
- **Tracking Issue:** `#379`
- **Parent User Story:** `US-0034` (`#372`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0250`
- **Size estimate:** `1 file / ~90 lines`
- **Planned PR:** 2/3, into `feat/frontend-overhaul`

## Technical Objective

Rebuild the consent screen with First Light: heading, the two existing paragraphs unchanged, `Accept`, and `Cancel`. It saves only on `Accept`, ignores a second press while saving, and offers retry on failure.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0034](../../../../requirements/user-stories/US-0034-first-light-profile-integrations.md) AC-7, AC-9, `apps/mobile/src/features/health/ConsentScreen.tsx`, `apps/mobile/src/ui/shell/Screen.tsx`, `apps/mobile/src/features/health/__tests__/integrations.test.tsx` (consent cases)
- **Files to create / modify:** `apps/mobile/src/features/health/ConsentScreen.tsx` (tests excluded)
- **Files NOT to touch:** `apps/mobile/src/features/theme/**`, API, schema, packages, and dependencies

## Execution Plan

1. Rebuild the view with `Screen`, `Button`, and `LoadError`; the text does not change.
2. Keep the `testID` values under the story rule and list any removed one here.
3. Adapt the consent tests.

Removed `testID` values: `health-consent-card-corner-tl`, `health-consent-card-header`, `health-consent-card-code`, `health-consent-card-body`, `health-consent-card-corner-br` (Observatory card wrapper), `health-consent-error-message` (`LoadError` puts the message on the base ID), `health-consent-screen-dot-matrix` (old screen container).

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All pass; AC-7, AC-9 covered.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a behavior of the current screen lost in the move.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: PASS (no findings).
