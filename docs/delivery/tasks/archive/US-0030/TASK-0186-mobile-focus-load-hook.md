# TASK-0186: Mobile: Loading hook for screen data

- **ID:** `TASK-0186`
- **Tracking Issue:** `#290`
- **Parent User Story:** `US-0030` (`#288`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `3 files / ~130 lines`
- **Planned PR:** 1/3, into `feat/frontend-overhaul`

## Technical Objective

Give screens one hook, `useFocusLoad`, for the loading logic now repeated in the three `Home` cards, and move `parseApiError` out of the old `ErrorBanner` so new screens do not import old components.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0030](../../../../requirements/user-stories/US-0030-first-light-home.md) AC-10, `apps/mobile/src/features/nutrition/DailyNutritionCard.tsx` lines 20-65 (the logic to reproduce), `apps/mobile/src/components/ErrorBanner.tsx`
- **Files to create / modify:** `apps/mobile/src/lib/api-error.ts`, `apps/mobile/src/lib/useFocusLoad.ts`, `apps/mobile/src/components/ErrorBanner.tsx` (re-export only), plus test files beside the code
- **Files NOT to touch:** every other importer of `parseApiError`, every screen

## Execution Plan

1. Move `parseApiError` and `ParsedApiError` unchanged to `lib/api-error.ts`; `ErrorBanner.tsx` re-exports both, so no importer changes.
2. Write `useFocusLoad(request, errorMessage)`, returning `data`, `loading`, `error`, and `retry`. It loads on every focus.
3. Ignore a response older than the latest request. A `401` sets no error. An error keeps the data already loaded.
4. Test each rule.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Tests cover: first load, reload on focus, older response after a newer one, `401`, failed response, thrown network error, error after data (data kept), retry, and unmount or blur during a request. Existing tests pass unchanged.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** 36 files import `parseApiError` through `ErrorBanner`.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (one Should fix, missing assertion on the offline error, resolved).
