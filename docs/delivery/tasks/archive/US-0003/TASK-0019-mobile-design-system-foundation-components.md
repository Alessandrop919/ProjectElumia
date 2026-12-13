# TASK-0019: Mobile Space Theme Engine, Local Fonts, `react-native-svg`, and Core UI Primitives

- **ID:** `TASK-0019`
- **Tracking Issue:** `#28`
- **Parent User Story:** `US-0003` (`#24`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0018`

## Technical Objective

Establish the Elumia Design System foundation in `apps/mobile/`: install approved `react-native-svg`, bundle local `IBM Plex Sans` + `JetBrains Mono` `.ttf` fonts via `expo-font`, implement the 10 Space Theme palettes (`5 Dark` default `umbra` + `5 Light` default `aphelion`) with zero-flash `elumia.appearance.v2` storage, and build/update the approved Core UI primitives (`ElumiaLogo`, `Button`, `TelemetryTag`, `ObservatoryCard`, `SegmentedControl`, `ScreenContainer`, `FormField`, `ErrorBanner`, `UserAvatar`).

## File Scope

- **Files to read before starting:** `AGENTS.md`, `apps/mobile/AGENTS.md`, `apps/mobile/README.md`, `apps/mobile/package.json`, `apps/mobile/app.json`, `docs/designs/DESIGN_SYSTEM.md`, `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/features/theme/{tokens.ts,ThemeProvider.tsx,appearance-storage.ts}`, `apps/mobile/src/components/{ScreenContainer.tsx,FormField.tsx,ErrorBanner.tsx,UserAvatar.tsx}`
- **Files to create / modify:**
  - Modify `apps/mobile/package.json` and root `pnpm-lock.yaml` (via `npx expo install react-native-svg`)
  - Add local `.ttf` fonts under `apps/mobile/assets/fonts/` (`IBM Plex Sans` 400/500/600, `JetBrains Mono` 400/500/600)
  - Modify `apps/mobile/src/app/_layout.tsx` (font loading via `expo-font` + `dark_theme`/`light_theme` sync with `ThemeProvider`)
  - Modify `apps/mobile/src/features/theme/tokens.ts`, `ThemeProvider.tsx`, `appearance-storage.ts`
  - Create `apps/mobile/src/components/ElumiaLogo.tsx`, `Button.tsx`, `TelemetryTag.tsx`, `ObservatoryCard.tsx`, `SegmentedControl.tsx`
  - Modify `apps/mobile/src/components/ScreenContainer.tsx`, `FormField.tsx`, `ErrorBanner.tsx`, `UserAvatar.tsx`
  - Update `apps/mobile/src/features/theme/__tests__/ThemeProvider.test.tsx` and add unit tests for `ElumiaLogo` and new Core UI primitives
- **Files NOT to touch:** `supabase/**`, `apps/api/**`, `packages/api-client/**`, `apps/mobile/src/app/(app)/**`, `apps/mobile/src/app/(auth)/**`, `apps/mobile/src/app/(onboarding)/**`, `ios/`, `android/`

## Execution Plan

1. Check Expo SDK 58 docs (`https://docs.expo.dev/versions/v58.0.0/`) for `react-native-svg` and `expo-font` usage/Jest mocking requirements.
2. Install `react-native-svg` inside `apps/mobile/` using `npx expo install react-native-svg` (explicitly approved on `2026-12-13`).
3. Add official open-source `.ttf` font files (`IBM Plex Sans` 400/500/600 and `JetBrains Mono` 400/500/600) in `apps/mobile/assets/fonts/` and wire `useFonts` in `apps/mobile/src/app/_layout.tsx` with `expo-splash-screen` hold/hide.
4. Rewrite `apps/mobile/src/features/theme/tokens.ts` with all 5 Dark (`umbra` default) + 5 Light (`aphelion` default) palettes, derived opacity tokens (`brandAmberTint`, `brandAmberGlow`, `accentPrimaryTint`, `accentSecondaryTint`, `dotMatrix`), semantic `warn`/`danger` tokens, and typography tokens (`IBM Plex Sans` + `JetBrains Mono` + `tabular-nums`).
5. Update `appearance-storage.ts` (`elumia.appearance.v2`) and `ThemeProvider.tsx` to persist/hydrate `{ themeMode, darkTheme, lightTheme }`, compute `activeThemeId` from `resolvedScheme`, and reset to `{ system, umbra, aphelion }` on sign-out.
6. Implement `ElumiaLogo` (4-point diffraction star SVG `viewBox="0 0 64 64"` + `Elumia` wordmark), `Button` (Group A Wireframe + Group C Terminal Command), `TelemetryTag` (Style A Bracketed), `ObservatoryCard` (Hybrid B+A), `SegmentedControl` (Style A Engineering Grid), and align `ScreenContainer` (dot-matrix canvas), `FormField` (Style B Terminal Underline + optional Style A boxed/unit variant), `ErrorBanner`, and `UserAvatar`.
7. Update/add Jest/RNTL tests for `ThemeProvider`, appearance storage, `ElumiaLogo`, and Core UI primitives, and ensure compatibility for `TASK-0020` screen updates.

## Verification and Test Plan

- **Commands to run:** Inside `apps/mobile/`: `npx tsc --noEmit`, `npx expo lint`, `npx jest src/features/theme/__tests__/ThemeProvider.test.tsx` (and new component tests; note full `npx jest` passes cleanly after `TASK-0020` migrates screen references from `accentColor` to `darkTheme`/`lightTheme`).
- **Expected verification outcomes:** Zero TypeScript/ESLint errors in theme/component foundation; all 10 space palettes, local font loading, `ElumiaLogo` SVG geometry, and Core UI primitives verified (`US-0003` AC-3, AC-4).

## Security and Data Impact

- **Data / Auth / Storage:** Local appearance cache key bumped to `elumia.appearance.v2` (still compact, outside Supabase Auth session blob, cleared on sign-out).
- **Dependencies introduced:** `react-native-svg` via `npx expo install react-native-svg` (explicitly approved by user on `2026-12-13` for the 4-point Elumia SVG logo across iOS/Android/Web). No `@expo-google-fonts/*` packages added.

## Risks and Rollback

- **Known risks:** `react-native-svg` or `expo-font` Jest mock nuances under `jest-expo` SDK 58; screen files still importing legacy `accentColor` will require `TASK-0020` before full-app `tsc` is green (sequence strictly `TASK-0019` -> `TASK-0020`).
- **Rollback strategy:** Revert `apps/mobile/` and `pnpm-lock.yaml` changes prior to commit.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- `[x]` Independent review completed: `PASS` (isolated Deep/`pro` review; zero blocking findings).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md) (`react-native-svg` and local `.ttf` font strategy approved on `2026-12-13`).
