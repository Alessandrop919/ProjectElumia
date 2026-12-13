# TASK-0009: Fix Infinite Spinner on `/callback`, Silent Login Failures, and Frontend Auth Feedback States

- **ID:** `TASK-0009`
- **Tracking Issue:** `#13`
- **Parent User Story:** `US-0001` (`#3`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none`

## Technical Objective

Fix two user-facing authentication UX bugs discovered during live browser QA of `US-0001`, and ensure clear, explicit frontend feedback for both failure and success outcomes across the authentication screens:

1. **Infinite loading spinner on `/(auth)/callback` ("Verifying your email"):** When PKCE verification succeeds (or a Web session is detected) and `callback.tsx` calls `await refreshMe(); return;`, if `refreshMe()` fails to load the account (e.g., backend returns `401` and `AuthProvider` transitions to `Unauthenticated`), `callback.tsx` remains stuck in `phase === 'processing'` indefinitely because `RootNavigationGuard` in `apps/mobile/src/app/_layout.tsx` does not redirect away from `(auth)` routes while `Unauthenticated`. Transition `/callback` cleanly out of `'processing'` into an explicit error state (with actionable message and *"Continue to Sign in"* CTA) whenever `refreshMe()` returns `null` without entering `NetworkError`, and show clear confirmation feedback on success before/during navigation.
2. **Silent sign-in rejection and unverified-email feedback on `/(auth)/login`:** When `GET /v1/me` returns `401` right after `signInWithPassword` succeeds, `AuthProvider` currently clears the session with `bootstrapError = null`, leaving `/login` with zero error feedback. Surface an explicit, user-visible error message on `/login` whenever an active sign-in or session bootstrap fails with `401` / unauthorized rejection, and verify that attempting to sign in with an unverified email (`email_not_confirmed`) reliably displays the error banner and *"Verify email or resend link"* action.
3. **Clear success and failure responses across auth flows:** Ensure auth screens (`login.tsx`, `callback.tsx`, and related auth flow screens if missing) never fail or complete silently — display clear inline error banners on failure and clear status/confirmation feedback on success (e.g., verification confirmed, resend link sent, password reset email sent, sign-in/account loading progress).

## File Scope

- **Files to read before starting:**
  - `AGENTS.md`
  - `apps/mobile/AGENTS.md`
  - `apps/mobile/README.md`
  - `docs/designs/features/v1-auth-onboarding-profile.md`
  - `docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md`
  - `apps/mobile/src/features/auth/AuthProvider.tsx`
  - `apps/mobile/src/app/_layout.tsx`
  - `apps/mobile/src/app/(auth)/callback.tsx`
  - `apps/mobile/src/app/(auth)/login.tsx`
  - `apps/mobile/src/app/(auth)/verify-email.tsx`
  - `apps/mobile/src/app/(auth)/forgot-password.tsx`
  - `apps/mobile/src/app/(auth)/reset-password.tsx`
  - `apps/mobile/src/features/auth/__tests__/AuthProvider.test.tsx`
- **Files to create / modify:**
  - `apps/mobile/src/features/auth/AuthProvider.tsx`
  - `apps/mobile/src/app/(auth)/callback.tsx`
  - `apps/mobile/src/app/(auth)/login.tsx`
  - `apps/mobile/src/features/auth/__tests__/AuthProvider.test.tsx`
  - `apps/mobile/src/features/auth/__tests__/auth-screens.test.tsx` (new RNTL regression tests for `/callback` and `/login` success/failure feedback)
  - *(Only if needed for missing success/failure banners: `apps/mobile/src/app/(auth)/verify-email.tsx`, `apps/mobile/src/app/(auth)/forgot-password.tsx`, `apps/mobile/src/app/(auth)/reset-password.tsx`)*
- **Files NOT to touch:**
  - `apps/api/**`
  - `packages/api-client/**`
  - `supabase/**`
  - `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`

## Execution Plan

1. Update `AuthProvider.tsx` to preserve a clear, dismissible `authError` (or `sessionError`) message when a `401` API rejection clears an active session (and clear it on subsequent successful auth transitions or explicit dismissal) so `/login` and `/callback` never fail silently without user feedback. Maintain the ADR-0002 invariant (no custom `401` refresh-retry loop; `supabase.auth.signOut({ scope: 'local' })` only).
2. Update `apps/mobile/src/app/(auth)/callback.tsx` so that if `await refreshMe()` returns `null` (and auth status is not `NetworkError`, which is handled by the root retry screen), `phase` transitions out of `'processing'` into `'error'` with a clear, actionable message and *"Continue to Sign in"* button instead of hanging on *"Verifying your email"*. Ensure a brief clear success confirmation/transition state when verification succeeds.
3. Update `apps/mobile/src/app/(auth)/login.tsx` to surface both:
   - explicit unverified-email feedback (`email_not_confirmed` / `"email not confirmed"`) with `ErrorBanner` and *"Verify email or resend link"* CTA, and
   - `AuthProvider`'s session-rejection error banner when `signInWithPassword` succeeds against Supabase Auth but `GET /v1/me` rejects the session (`401`).
4. Review `/verify-email`, `/forgot-password`, and `/reset-password` for any silent success or failure gaps and ensure consistent user-visible success/error banners where missing.
5. Add automated Jest + React Native Testing Library tests in `apps/mobile/src/features/auth/__tests__/` covering:
   - `/callback` transitioning from `'processing'` to `'error'` (no infinite spinner) when `refreshMe()` returns `null` / `401`;
   - `/callback` completing cleanly when `refreshMe()` succeeds;
   - `/login` displaying the unverified-email error banner + *"Verify email or resend link"* CTA when `signInWithPassword` returns `email_not_confirmed`;
   - `/login` displaying an explicit error banner when post-login `GET /v1/me` returns `401` and triggers local sign-out.
6. Run TypeScript typecheck, Expo ESLint, and Jest test suite.

## Verification and Test Plan

- **Commands to run (from repository root):**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:**
  - `tsc --noEmit` exits 0 with zero errors.
  - `expo lint` exits 0 with zero errors/warnings.
  - All Jest (`jest-expo` + RNTL) tests pass, including new regression tests for `/callback` error/success transitions, unverified-email login feedback, and post-login `401` error display.

## Security and Data Impact

- **Data / Auth / Storage:** Preserves all ADR-0002 invariants (no custom `401` refresh-retry interceptor, local sign-out on `401`, Web URL auth parameter scrubbing, no secret exposure in error messages). Displays only safe user-facing messages.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Stale `authError` message persisting across unrelated navigations if not cleared on new sign-in attempts or successful auth state transitions; mitigated by clearing on `handleSubmit` and on `Completed`/`NeedsProfile` transitions.
- **Rollback strategy:** Revert modified files under `apps/mobile/src/` prior to commit.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review completed: `PASS` (isolated `research` reviewer, zero blocking findings).
- [x] Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md).
