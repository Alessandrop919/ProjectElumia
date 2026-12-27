# TASK-0265: Mobile: show and send consent version 2

- **ID:** `TASK-0265`
- **Tracking Issue:** `#392`
- **Parent User Story:** `US-0037` (`#388`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0264`
- **Size estimate:** `2 files / ~40 lines`
- **Planned PR:** 1/1, into `feat/frontend-overhaul`

## Technical Objective

Show the version 2 text on the consent screen and send `CONSENT_VERSION = 2` on `Accept` (AC-1, AC-3, AC-4).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; [US-0037](../../../../requirements/user-stories/US-0037-health-consent-versioning.md) Consent text, version 2; `apps/mobile/src/features/health/ConsentScreen.tsx`; `apps/mobile/src/features/health/__tests__/integrations.test.tsx` (consent cases)
- **Files to create / modify:** `apps/mobile/src/features/health/ConsentScreen.tsx`, `apps/mobile/README.md` (only if its contract changes); tests `apps/mobile/src/features/health/__tests__/integrations.test.tsx`
- **Files NOT to touch:** `IntegrationsScreen.tsx` logic, `apps/api/`, `supabase/`

## Execution Plan

1. Replace the text with the approved version 2.
2. Add `CONSENT_VERSION = 2` and send it as the request body.
3. Test the sent body and the text.

## Verification and Test Plan

- **Commands to run:** the lint, typecheck, and test commands of `apps/mobile/AGENTS.md`
- **Expected verification outcomes:** Tests pass; `Accept` sends `{"version": 2}`.

## Security and Data Impact

- **Data / Auth / Storage:** none beyond the consent version sent to the API.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** The text and the constant must change together in a later version.
- **Rollback strategy:** Revert the task commit together with `TASK-0264`.

## Review

- [x] Independent review verdict: `PASS` (round 1; no blocking findings, one Nice to have resolved).
