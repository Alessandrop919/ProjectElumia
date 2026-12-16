# mobile (`apps/mobile`)

## Overview

Cross-platform iOS, Android, and Web SPA client for `ProjectElumia` built with Expo, React Native, Expo Router, and TypeScript (`package.json` holds exact versions). Implements V1 Auth/Onboarding/Profile ([ADR-0002](../../docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md)), V1.1 `(app)` tabs and DiceBear `9.x` avatars, and `US-0003` Observatory Design System alignment ([DESIGN_SYSTEM.md](../../docs/designs/DESIGN_SYSTEM.md)) with 10 synced Space Themes (`elumia.appearance.v2`), local fonts, `ElumiaLogo`, Core UI primitives, and Precision Dock, plus `US-0004` Workouts Core ([user story](../../docs/requirements/user-stories/US-0004-workouts-core.md)): a `Workouts` tab for logging, editing, duplicating, and browsing hybrid sessions, an exercise catalog, and the `Home` Weekly Workout Summary. Area rules live in [AGENTS.md](./AGENTS.md) and root [../../AGENTS.md](../../AGENTS.md).

## Interface

- **Manifest & scripts (`[package.json]`):** Private package `mobile` (`main = "expo-router/entry"`), consuming `@elumia/api-client` (`workspace:*`), `@supabase/supabase-js`, Expo SDK modules, `react-native-svg`, ESLint, and `jest-expo` + RNTL. Scripts: `start`, `android`, `ios`, `web`, `lint`, `test`.
- **Config & local assets:**
  - `[app.json]` — `scheme = "elumia"`, `userInterfaceStyle = "automatic"`, `web.output = "single"`, plugins (`expo-router`, `expo-splash-screen`, `expo-secure-store`), `typedRoutes = true`, `reactCompiler = true`.
  - `[.env.example]` — `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_API_BASE_URL`.
  - `[assets/fonts/]` — 6 local `.ttf` files (`IBM Plex Sans` & `JetBrains Mono` 400/500/600) loaded offline via `expo-font` while holding splash screen.
  - `[eslint.config.js]`, `[jest.config.js]`, `[jest.setup.ts]`, `[tsconfig.json]` — Flat ESLint config, `jest-expo` preset + module mocks, strict TypeScript (`@/*` -> `src/*`, `@/assets/*` -> `assets/*`).
- **Source layout (`src/`):**
  - `src/app/` — Expo Router routes: root `_layout.tsx` (font loader, `SafeAreaProvider`, `ThemeProvider`, `AuthProvider`, `AppearanceProfileSync`, `RootNavigationGuard`), `index.tsx`, `(auth)/` (`login`, `signup`, `verify-email`, `callback`, `forgot-password`, `reset-password`), `(onboarding)/profile-setup.tsx`, and `(app)/` (`_layout.tsx` 3-tab Precision Dock `Home` · `Workouts` · `Profile` with desktop Web containment `maxWidth: 520`, hidden on the logger and session detail; `home.tsx` with the Weekly Workout Summary card; `profile.tsx`; `workouts/` stack: `index.tsx` paginated, filtered history with inline duplicate, `new.tsx` logger, `[id].tsx` detail/edit, `exercises.tsx` catalog and custom-exercise management).
  - `src/lib/` — `session-storage.ts` (`expo-secure-store` on native / `window.localStorage` on web), `supabase.ts` (PKCE + native `AppState` auto-refresh), `api.ts` (`@elumia/api-client` Bearer interceptor + `401` local sign-out).
  - `src/features/auth/` — `AuthProvider.tsx` (6-state machine: `Bootstrapping`, `Unauthenticated`, `PasswordRecovery`, `NetworkError`, `NeedsProfile`, `Completed`), `deep-links.ts`, `device-defaults.ts`, and `__tests__/`.
  - `src/features/theme/` — `tokens.ts` (10 Space Themes + typography/opacity tokens per [DESIGN_SYSTEM.md](../../docs/designs/DESIGN_SYSTEM.md)), `appearance-storage.ts` (synchronous `elumia.appearance.v2` cache), `ThemeProvider.tsx` (`useTheme()`, live preview/commit/reset), and `__tests__/ThemeProvider.test.tsx`.
  - `src/features/workouts/` — `WorkoutEditor.tsx` (grouped-block strength/cardio form), `ExercisePickerModal.tsx` (search + inline custom exercise), `ConfirmModal.tsx`, `ConstellationChart.tsx` (intra-session SVG chart), `exercise-artwork.ts` (one shared placeholder image for the 45 standard slugs, SVG fallback for custom ones), `units.ts` (metric/imperial conversion, parsing, and formatting), `open-history.ts` (the `Home` History shortcut), and `__tests__/`.
  - `src/features/profile/` — `avatar.ts` (DiceBear `9.x` URL builder/parser, opaque seed generator, Unicode-safe initials), `preferences.ts` (`SelectOption`, `LOCALE_OPTIONS`, `TIMEZONE_OPTIONS`, `withCurrentOption`), `regions.ts` (static ISO countries, languages, and IANA timezones), and `__tests__/` (`avatar.test.tsx`, `home-shell.test.tsx`, `preferences.test.ts`, `profile-flow.test.tsx`).
  - `src/components/` — Observatory UI primitives: `Button.tsx`, `ElumiaLogo.tsx`, `ErrorBanner.tsx`, `FormField.tsx`, `ObservatoryCard.tsx`, `ScreenContainer.tsx`, `SegmentedControl.tsx`, `SelectField.tsx` (themed dropdown selector consuming `SelectOption`, with optional search), `TelemetryTag.tsx`, `UserAvatar.tsx` (`expo-image` + deterministic initials fallback), and `__tests__/CorePrimitives.test.tsx`.

## Invariants

- **Strict typing, CNG & routing:** Strict TS + React Compiler enabled; `ios/` and `android/` are CNG-generated and gitignored; all routes live under `src/app/` (authenticated Home at `(app)/home.tsx` so `/` stays `index.tsx`); non-route code stays outside `src/app/` ([AGENTS.md](./AGENTS.md)).
- **Auth, cache & media (`ADR-0002`):** Uses Supabase publishable key only and accesses `app.profiles` exclusively through `@elumia/api-client` -> `apps/api/`; no custom `401` refresh-retry interceptor (`401` triggers `signOut({ scope: 'local' })`); `AuthProvider` sends `GET /v1/me` with the token of the session it is loading, not the one in storage; transient/`503` bootstrap errors preserve session & cache in `NetworkError`; `elumia.appearance.v2` is stored separately from the auth session (respecting Android's 2048-byte `SecureStore` ceiling), hydrates synchronously on frame 0, and clears on `Unauthenticated`; Web CSP must allow `img-src 'self' data: https://api.dicebear.com`.
- **Workouts data & units:** workout data goes only through `@elumia/api-client`; values are sent and stored in kg/km and converted to the profile `unit_system` in `units.ts`; an unedited converted weight or distance keeps its stored value on save.
- **Unsaved input:** in the workout logger and session editor, in-app Back and Android hardware Back ask before discarding changes (browser Back on Web is not guarded; the custom-exercise forms close without asking); a repeated `SIGNED_IN` for the same user keeps the current screen mounted.
- **History shortcut:** `History` on `Home` returns to the History already in the `Workouts` stack; with the logger or a session edit open it stacks History on top instead, so the draft survives.
- **Design System & workspace build:** All tokens, fonts, and primitives follow [DESIGN_SYSTEM.md](../../docs/designs/DESIGN_SYSTEM.md) with zero ad-hoc hex colors; `@elumia/api-client` `dist/` must be built before mobile checks on a fresh clone (see root [../../README.md](../../README.md)).

## Side Effects

- Network calls to `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_API_BASE_URL`, and `https://api.dicebear.com/9.x/.../png` (`expo-image` `memory-disk` cache).
- Persists sessions and `elumia.appearance.v2` in `expo-secure-store` (native) or `window.localStorage` (web), binds native `AppState` listeners, and scrubs auth params from Web URLs via `window.history.replaceState`.

## Verification

Ensure fresh-clone prerequisites in root [../../README.md](../../README.md) (`@elumia/api-client` `dist/` build and `expo-env.d.ts`) are satisfied. From repo root:
- `pnpm run typecheck:mobile`
- `pnpm run lint:mobile`
- `pnpm --filter mobile run test`
