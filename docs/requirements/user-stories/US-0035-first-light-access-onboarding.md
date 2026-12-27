# US-0035: First Light Access and Onboarding

- **ID:** `US-0035`
- **Tracking Issue:** `#412`
- **Status:** `In Review`
- **Priority:** `High`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Sections 3.1, 3.2
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 2, 5, 7, 9.3, 10; [v1-auth-onboarding-profile.md](../../designs/features/v1-auth-onboarding-profile.md); [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md)

## Statement

**As a** new or returning user
**I want** sign-in, sign-up, password recovery, email verification, first profile setup, and the startup screens to use the First Light visual language
**So that** the app looks the same from the first screen, while every route and behavior stays as it is

## Context

Every signed-in screen uses First Light. The seven signed-out and onboarding screens, and the two startup screens, still use the Observatory look. This story rebuilds their views. Routes, deep links, `AuthProvider`, Supabase calls, validation rules, and the profile API do not change. No package, endpoint, schema, or security change.

The First Light preview does not draw these screens. The visual reference is a set of local mockups, not kept in Git, and the `390px` and desktop screenshots. Where a mockup and this story differ, the story wins.

## Screen Inventory

| Screen | File under `apps/mobile/src/app/` | Lines today |
| :--- | :--- | ---: |
| Sign in | `(auth)/login.tsx` | 200 |
| Create account | `(auth)/signup.tsx` | 194 |
| Verify your email | `(auth)/verify-email.tsx` | 190 |
| Forgot password | `(auth)/forgot-password.tsx` | 155 |
| Set a new password, four states | `(auth)/reset-password.tsx` | 369 |
| Email callback, four states | `(auth)/callback.tsx` | 304 |
| First profile setup | `(onboarding)/profile-setup.tsx` | 206 |
| Startup: loading and connection error | `_layout.tsx`, `index.tsx` | parts of both |

## Layout

One column, at most the phone width, on the sky. From `960px` it is centered in both directions. No dock.

```text
* Elumia
(crescent moon, Sign in only)
Title
One sentence

Label
[ field ]
Message of the form, if any
[          Main action          ]
( Second action )
Link                        Link
```

## Acceptance Criteria

1. **AC-1 (Sign in):** Email and password validation, the `Sign in` action with its loading state, the unverified-email message with `Verify email or resend link`, the error left by the session with `Dismiss`, and both links work as today. A decorative crescent moon sits above the title.
2. **AC-2 (Sign up and verify):** The three fields and their rules, the move to `Verify your email`, the address shown or typed there, resend with its sent message and error, and the way back to `Sign in` work as today.
3. **AC-3 (Recovery):** `Forgot password` and the `preparing`, `ready`, `missing verifier`, and `error` states of `reset-password` keep their actions, including `Cancel` and `Request a new reset link`.
4. **AC-4 (Callback):** The `processing`, `success`, `cross device`, and `error` states keep their behavior. `processing` here and `preparing` in `reset-password` show title and sentence only, without a spinner.
5. **AC-5 (First profile):** Display name, locale, timezone, unit system, `Complete setup`, field errors from the server, the save error with retry, and `Sign out` work as today. Locale and timezone use the First Light `SelectField`.
6. **AC-6 (Startup):** Loading shows the logo star and `Loading your account`. The connection error says the session is kept, shows the error from the session or `Unable to reach the server. Check your connection and try again.`, and offers `Try again` and `Sign out`.
7. **AC-7 (Errors):** A form error is one sentence in `dangerText` above the main action, announced when it appears. A field error stays under its field. The save error of the first profile is the exception: it uses `LoadError` (`ink` sentence with `Try again`). No codes or tags.
8. **AC-8 (Accessibility):** Targets at least `44 × 44`, a heading on every screen except startup loading, nothing conveyed by color alone, the moon hidden from screen readers, usable at `200%` text size and with the keyboard open. Password managers and autofill keep working (`autoComplete` and `textContentType` unchanged).
9. **AC-9 (Regression):** Routes and contracts do not change. These screens import nothing from `@/components`, and no colors, fonts, or type styles from `@/features/theme/tokens` (the font loading list in `_layout.tsx` stays until `US-0036`). `testID` values stay on surviving elements, except those listed in its tasks. `typecheck:mobile`, `lint:mobile`, and the mobile tests pass. The screens are checked at `390px` and desktop in `umbra` and `aphelion`.

## Text Changes

| Today | New |
| :--- | :--- |
| `Access your ProjectElumia account.` | `Access your Elumia account.` |
| `Choose how you appear in ProjectElumia and ...` | `Choose how you appear and confirm your regional preferences.` |
| `Register with your email address and a password of at least 8 characters.` | `Register with your email address.` (the field hint keeps the rule) |
| `Choose a new password of at least 8 characters. You will sign in again afterward.` | `You will sign in again afterward.` |
| `I've verified my email — Sign in` | `I've verified my email, sign in` |
| `SYS.00 // INITIALIZING TELEMETRY`, `SYS.00 // LOADING SESSION` | `Loading your account` |
| `Retry` on the connection error | `Try again` |

The other sentences stay, without section codes and telemetry tags. While an action is running, the First Light `Button` shows only a spinner, so `Signing in...`, `Sending...`, and the other loading labels are no longer visible.

## Removed

- The nine components only these screens use: `Button`, `ElumiaLogo`, `ErrorBanner`, `FormField`, `ObservatoryCard`, `ScreenContainer`, `SegmentedControl`, `SelectField`, `TelemetryTag`, all under `components/`, with their tests.

## Out of Scope

- New sign-in methods, a show-password control, or a password strength meter.
- Old theme tokens and old font files (`US-0036`), and the PR to `main`.
- `ui/kit` and the `/kit` route, apart from showing the new pieces.

## Dependencies and Constraints

- `US-0029` to `US-0034`. Changes only the view of `US-0001`.
- Old and new components never share a screen.
- `DESIGN_SYSTEM.md` gains two rows in Section 7 and a sentence in Section 5 (approved document, needs approval).
- A real Android phone is needed for the email links, the keyboard, and autofill.

## Approved Decisions (2026-12-27)

| # | Question | Decision |
| :--- | :--- | :--- |
| 1 | Sign in: variant A (plain) or B (crescent moon)? | B, with a written exception in `DESIGN_SYSTEM.md` Section 1, because this moon carries no value. |
| 2 | Are the startup loading and connection error screens part of this story? | Yes. |
| 3 | Are the old components removed here or in `US-0036`? | Here. |
| 4 | Text changes above | As listed. |

## Derived Tasks

- [ ] [`TASK-0281`](../../delivery/tasks/archive/US-0035/TASK-0281-docs-access-texts.md) (`#413`)
- [ ] [`TASK-0282`](../../delivery/tasks/archive/US-0035/TASK-0282-mobile-form-error.md) (`#414`)
- [ ] [`TASK-0283`](../../delivery/tasks/archive/US-0035/TASK-0283-mobile-text-link.md) (`#415`)
- [ ] [`TASK-0284`](../../delivery/tasks/archive/US-0035/TASK-0284-mobile-centered-screen-decorative-moon.md) (`#416`)
- [ ] [`TASK-0285`](../../delivery/tasks/archive/US-0035/TASK-0285-mobile-auth-screen.md) (`#417`)
- [ ] [`TASK-0286`](../../delivery/tasks/archive/US-0035/TASK-0286-mobile-sign-in.md) (`#418`)
- [ ] [`TASK-0287`](../../delivery/tasks/archive/US-0035/TASK-0287-mobile-sign-up.md) (`#419`)
- [ ] [`TASK-0288`](../../delivery/tasks/archive/US-0035/TASK-0288-mobile-verify-email.md) (`#420`)
- [ ] [`TASK-0289`](../../delivery/tasks/archive/US-0035/TASK-0289-mobile-forgot-password.md) (`#421`)
- [ ] [`TASK-0290`](../../delivery/tasks/archive/US-0035/TASK-0290-mobile-reset-password.md) (`#422`)
- [ ] [`TASK-0291`](../../delivery/tasks/archive/US-0035/TASK-0291-mobile-callback.md) (`#423`)
- [ ] [`TASK-0292`](../../delivery/tasks/archive/US-0035/TASK-0292-mobile-profile-setup.md) (`#424`)
- [ ] [`TASK-0293`](../../delivery/tasks/archive/US-0035/TASK-0293-mobile-startup-screens.md) (`#425`)
- [ ] [`TASK-0294`](../../delivery/tasks/archive/US-0035/TASK-0294-mobile-remove-form-components.md) (`#426`)
- [ ] [`TASK-0295`](../../delivery/tasks/archive/US-0035/TASK-0295-mobile-remove-layout-components.md) (`#427`)

## Definition of Ready Checklist

- [x] The four decisions above are resolved (2026-12-27).
- [x] Story, tasks, and document changes approved by the user (2026-12-27).
- [x] Tasks planned and every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) satisfied.
