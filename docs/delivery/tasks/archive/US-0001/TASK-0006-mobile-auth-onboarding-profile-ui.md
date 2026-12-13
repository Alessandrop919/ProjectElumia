# TASK-0006: Expo Router Auth, Onboarding, and Profile Screens, Route Guard Wiring, and Profile Flow Component Tests

- **ID:** `TASK-0006`
- **Tracking Issue:** `#9`
- **Parent User Story:** [US-0001](../../../../requirements/user-stories/US-0001-auth-onboarding-profile.md) (`#3`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** [TASK-0005](TASK-0005-mobile-reset-infra-auth-provider.md) (`#8`), [ADR-0002](../../../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

## Technical Objective

Complete Wave 4 of [v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md): build the shared UI form/error components (`ScreenContainer`, `FormField`, `ErrorBanner`), wire the root Expo Router auth/recovery/onboarding navigation guard in `apps/mobile/src/app/_layout.tsx` and `index.tsx`, implement all `(auth)`, `(onboarding)`, and `(app)` screens satisfying CUJs 1–6 across iOS, Android, and Web, and add React Native Testing Library integration tests for onboarding, profile editing, callback handling, password recovery, and in-place vs. bootstrap error handling.

## File Scope

- **Files to read before starting:**
  - [AGENTS.md](../../../../../AGENTS.md) and [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md) *(keep non-route components/hooks/utilities outside `src/app/`; consult Expo SDK 58 Router docs)*
  - [v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md) (CUJs 1–6 + Expo Router Navigation Layout + Wave 4 items 22–24)
  - [ADR-0002-session-persistence-web-client-contract.md](../../../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md)
  - [US-0001-auth-onboarding-profile.md](../../../../requirements/user-stories/US-0001-auth-onboarding-profile.md)
  - `apps/mobile/src/features/auth/AuthProvider.tsx`, `apps/mobile/src/features/auth/deep-links.ts`, `apps/mobile/src/features/auth/device-defaults.ts`, `apps/mobile/src/lib/api.ts`, `apps/mobile/src/lib/supabase.ts`
  - `packages/api-client/src/index.ts`
- **Files to create / modify:**
  - **Create (shared UI components outside `src/app/`):**
    - `apps/mobile/src/components/ScreenContainer.tsx`
    - `apps/mobile/src/components/FormField.tsx`
    - `apps/mobile/src/components/ErrorBanner.tsx`
  - **Modify (root Expo Router guard & entry):**
    - `apps/mobile/src/app/_layout.tsx`
    - `apps/mobile/src/app/index.tsx`
  - **Create (Expo Router route groups and screens under `src/app/`):**
    - `apps/mobile/src/app/(auth)/_layout.tsx`
    - `apps/mobile/src/app/(auth)/login.tsx`
    - `apps/mobile/src/app/(auth)/signup.tsx`
    - `apps/mobile/src/app/(auth)/verify-email.tsx`
    - `apps/mobile/src/app/(auth)/forgot-password.tsx`
    - `apps/mobile/src/app/(auth)/reset-password.tsx`
    - `apps/mobile/src/app/(auth)/callback.tsx`
    - `apps/mobile/src/app/(onboarding)/_layout.tsx`
    - `apps/mobile/src/app/(onboarding)/profile-setup.tsx`
    - `apps/mobile/src/app/(app)/_layout.tsx`
    - `apps/mobile/src/app/(app)/profile.tsx`
  - **Create (component/flow tests):**
    - `apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx`
- **Files NOT to touch:**
  - `apps/mobile/package.json`, `pnpm-lock.yaml`, `apps/mobile/ios/**`, `apps/mobile/android/**`, `supabase/**`, `apps/api/**`, `packages/api-client/**`, `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`.

## Execution Plan

1. **Shared UI Components (`apps/mobile/src/components/`):**
   - `ScreenContainer.tsx`: safe-area, keyboard-aware scrollable screen layout for mobile and Web SPA.
   - `FormField.tsx`: accessible labeled text input with inline validation error feedback (`accessibilityLabel` / `testID` friendly for RNTL).
   - `ErrorBanner.tsx`: in-place retryable error banner preserving active form state during transient network/`503` failures.
2. **Root Navigation Guard (`apps/mobile/src/app/_layout.tsx` & `index.tsx`):**
   - Wrap the router in `AuthProvider`, listen for native `elumia://callback` and `elumia://reset-password` deep links so incoming URLs route into `/(auth)/callback` or `/(auth)/reset-password` with query params preserved.
   - Implement the single centralized route guard:
     - Exempt `/(auth)/callback` and `/(auth)/reset-password` from premature redirects and preserve URL query parameters while `Bootstrapping`.
     - Render loading indicator during `Bootstrapping` and a dedicated retryable error screen (preserving stored session + "Retry" and "Sign out" actions) during bootstrap `NetworkError`.
     - Enforce `PasswordRecovery` -> stay on `/(auth)/reset-password`; `Unauthenticated` -> `/(auth)/*` (default `/(auth)/login`); `NeedsProfile` -> `/(onboarding)/profile-setup` (blocking `/(app)/*`); `Completed` -> `/(app)/profile`.
3. **Authentication Screens (`apps/mobile/src/app/(auth)/`):**
   - `login.tsx`: email + password sign-in (`signInWithPassword`), surface unverified-email error with direct navigation to `verify-email`, links to `signup` and `forgot-password`.
   - `signup.tsx`: email + password (>= 8 chars) + confirm-password validation, calling `supabase.auth.signUp` with platform redirect URL (`window.location.origin + '/callback'` on Web, `elumia://callback` on native) and navigating to `verify-email`.
   - `verify-email.tsx`: displays target email, "Resend verification email" action (`supabase.auth.resend({ type: 'signup', email })`), and "I've verified my email — Sign in" button to `/(auth)/login`.
   - `forgot-password.tsx`: sends password reset email via `supabase.auth.resetPasswordForEmail` pointing to `/reset-password` (Web) or `elumia://reset-password` (native).
   - `reset-password.tsx`: enters `PasswordRecovery` mode *before* exchanging PKCE `code` on native/web; validates new password (>= 8 chars) + confirm-password; calls `supabase.auth.updateUser({ password })`; calls `supabase.auth.signOut({ scope: 'local' })` on both completion and cancellation before routing to `/(auth)/login`; displays actionable same-device retry message if PKCE exchange fails due to missing `code_verifier`.
   - `callback.tsx`: exchanges PKCE `code` on same-device verification (`exchangeCodeForSession` on native / Web session detection + URL scrubbing) and triggers `GET /v1/me` bootstrap; if `code_verifier` is absent (cross-device click), displays a clear confirmation notice with a "Continue to Sign in" button to `/(auth)/login`.
4. **Onboarding & Account Profile Screens (`(onboarding)/` & `(app)/`):**
   - `(onboarding)/profile-setup.tsx`: requires trimmed non-empty `display_name` (`1..80`), pre-fills `locale`, `timezone`, and `unit_system` (`"metric" | "imperial"`) from `device-defaults.ts`, submits atomic `PUT /v1/me/profile` via `@elumia/api-client`, transitions `AuthProvider` to `Completed` on `200 OK`, keeps form mounted with `ErrorBanner` on transient/`503` errors, and provides a "Sign out" action (`scope: 'local'`).
   - `(app)/profile.tsx`: renders saved `display_name`, `locale`, `timezone`, and `unit_system` from `AuthProvider`, submits edits via `PUT /v1/me/profile` (displaying server `422` or transient `ErrorBanner` feedback in-place without losing input), and provides single-device "Sign out" (`scope: 'local'`).
5. **Component & Flow Tests (`apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx`):**
   - Using `jest-expo` and `@testing-library/react-native`, test:
     - `profile-setup.tsx` client validation (blank `display_name` blocked), atomic `PUT /v1/me/profile` transition from `NeedsProfile` -> `Completed`, in-place `ErrorBanner` preservation on `503`/network failure, and onboarding "Sign out" (`scope: 'local'`).
     - `profile.tsx` rendering, valid profile update persistence into `AuthProvider`, `422` validation feedback, and single-device sign-out.
     - `callback.tsx` same-device PKCE success vs. missing-`code_verifier` cross-device fallback, and `reset-password.tsx` `PasswordRecovery` flow + `signOut({ scope: 'local' })` on save/cancel + missing-`code_verifier` error state.

## Verification and Test Plan

- **Commands to run (from repository root):**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:**
  - Strict TypeScript (`typedRoutes: true`), ESLint + React Compiler checks, and all Jest + RNTL test suites (`deep-links.test.ts`, `AuthProvider.test.tsx`, `profile-flow.test.tsx`) pass cleanly.
  - Covers `US-0001` `AC-1` through `AC-6` UI, routing, validation, callback, recovery, and error-isolation requirements.

## Security and Data Impact

- **Data / Auth / Storage:** Scrubs PKCE/session query parameters from Web URL history, enforces local session cleanup after password recovery, prevents un-onboarded access to `(app)/*`, and avoids any unsanitized HTML rendering (`dangerouslySetInnerHTML`).
- **Dependencies introduced:** `none` beyond those installed in `TASK-0005`.

## Risks and Rollback

- **Known risks:** Expo Router `typedRoutes: true` requires `.expo/types/router.d.ts` to reflect the new route groups (`/(auth)/login`, `/(onboarding)/profile-setup`, `/(app)/profile`); run `npx expo customize tsconfig.json` or Expo's typed-routes generation step if `tsc --noEmit` reports stale starter route unions.
- **Rollback strategy:** Restore `apps/mobile/src/app/_layout.tsx` and `apps/mobile/src/app/index.tsx` and delete the newly created route/component/test files under `apps/mobile/src/`.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- `[x]` Independent review completed: `PASS` (zero blocking findings; 2 minor non-blocking notes on deep-link param forwarding and helper deduplication).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md).
