# TASK-0020: Align `(app)` Precision Dock, `Home`, `Profile` Space Theme Selector, and Auth/Onboarding Screens

- **ID:** `TASK-0020`
- **Tracking Issue:** `#29`
- **Parent User Story:** `US-0003` (`#24`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0019`

## Technical Objective

Migrate all existing Expo Router screens (`(app)/_layout`, `home`, `profile`, `(auth)/*`, `(onboarding)/profile-setup`, `index`) and RNTL test suites to the Elumia Design System Core UI primitives, Style A Precision Dock navigation (`Home` + `Profile`), and live-preview 5 Dark + 5 Light Space Theme selector.

## File Scope

- **Files to read before starting:** `AGENTS.md`, `apps/mobile/AGENTS.md`, `docs/designs/DESIGN_SYSTEM.md`, `apps/mobile/src/app/(app)/{_layout.tsx,home.tsx,profile.tsx}`, `apps/mobile/src/app/(auth)/*.tsx`, `apps/mobile/src/app/(onboarding)/profile-setup.tsx`, `apps/mobile/src/app/index.tsx`, `apps/mobile/src/features/profile/__tests__/*.tsx`, `apps/mobile/src/features/auth/__tests__/*.tsx`
- **Files to create / modify:**
  - Modify `apps/mobile/src/app/(app)/_layout.tsx`, `home.tsx`, `profile.tsx`
  - Modify `apps/mobile/src/app/(auth)/login.tsx`, `signup.tsx`, `forgot-password.tsx`, `reset-password.tsx`, `verify-email.tsx`, `callback.tsx`
  - Modify `apps/mobile/src/app/(onboarding)/profile-setup.tsx`, `apps/mobile/src/app/index.tsx`
  - Modify `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx`, `profile-flow.test.tsx`, `avatar.test.tsx`
  - Modify `apps/mobile/src/features/auth/__tests__/auth-screens.test.tsx`, `AuthProvider.test.tsx`
- **Files NOT to touch:** `supabase/**`, `apps/api/**`, `packages/api-client/**`, `apps/mobile/package.json`, `ios/`, `android/`

## Execution Plan

1. Upgrade `apps/mobile/src/app/(app)/_layout.tsx` to **Style A Precision Dock** (`56px` height, `1px` segmented cells on `surface`, `2px` `brandAmber` top-edge active indicator + `brandAmberTint` active cell) strictly for the 2 approved tabs (`Home`, `Profile`), centered cleanly on wide Web viewports.
2. Restyle `apps/mobile/src/app/(app)/home.tsx` with `ElumiaLogo`, greeting header + `UserAvatar`, `ObservatoryCard` (`SEC.01 // TELEMETRY`) showing `locale`, `timezone`, `unit_system`, `theme_mode`, `dark_theme`, `light_theme`, Group A primary CTA to `Profile`, and `ObservatoryCard` (`SEC.02 // WORKSPACE`) with `TelemetryTag` (`[status: ready]`).
3. Restyle `apps/mobile/src/app/(app)/profile.tsx` with `ObservatoryCard` sections, Avatar Studio, and the **Space Theme Selector**:
   - `SegmentedControl` for `theme_mode` (`System` / `Dark` / `Light`)
   - 5 Dark Observatory themes (`Umbra`, `Betelgeuse`, `Cassiopeia`, `Europa`, `Kepler`) with live preview
   - 5 Daylight Ephemeris themes (`Aphelion`, `Solstice`, `Lyra`, `Aurora`, `Ares`) with live preview
   - Group A primary Save button and Group C / Ghost Sign-Out button.
4. Restyle `(auth)/*`, `(onboarding)/profile-setup`, and `index.tsx` using `ElumiaLogo`, `ObservatoryCard`, `FormField` (Style B), `Button` (Group A/C), and `ErrorBanner` while preserving 100% of `US-0001` auth/recovery/onboarding flows and testIDs where appropriate.
5. Update all RNTL/Jest test suites (`home-shell`, `profile-flow`, `auth-screens`, `AuthProvider`, `avatar`) for `dark_theme`/`light_theme` and verify full `tsc`, `expo lint`, and `jest` suites pass.

## Verification and Test Plan

- **Commands to run:** Inside `apps/mobile/`: `npx tsc --noEmit`, `npx expo lint`, `npx jest`.
- **Expected verification outcomes:** Zero TypeScript errors, zero ESLint errors, and 100% passing Jest/RNTL suite across auth, onboarding, theme, avatar, home, and profile flows (`US-0003` AC-5, AC-6).

## Security and Data Impact

- **Data / Auth / Storage:** Preserves route guard protections (`Unauthenticated` / `NeedsProfile` blocked from `/(app)/*`), local sign-out (`scope: 'local'`), and strict DiceBear allowlist handling.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Updating visual layout or testIDs can break existing RNTL assertions; maintain clear, accessible labels and testIDs.
- **Rollback strategy:** `git checkout -- apps/mobile/src/app apps/mobile/src/features` prior to commit.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- `[x]` Independent review completed: `PASS` (isolated Standard/`flash` review; zero blocking findings).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md).
