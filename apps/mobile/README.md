# mobile (`apps/mobile`)

## Overview

Workspace package for the cross-platform mobile (iOS, Android) and web SPA client of `ProjectElumia` (`apps/mobile/`), built on Expo SDK 58, React Native 0.88, React 19.3, Expo Router, and TypeScript 6. Implements the V1 Authentication, Onboarding, and Account Profile vertical slice ([../../docs/designs/features/v1-auth-onboarding-profile.md](../../docs/designs/features/v1-auth-onboarding-profile.md)) and the V1.1 unified `(app)` `Tabs` shell (`Home` + `Profile`), automatic DiceBear `9.x` PNG avatars with offline initials fallback, and synced WCAG 2.1 AA theme/accent personalization with zero-flash local device caching ([../../docs/designs/features/v1-1-app-shell-avatar-theme.md](../../docs/designs/features/v1-1-app-shell-avatar-theme.md), [../../docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md](../../docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md)). Area-specific operational instructions are defined in [AGENTS.md](./AGENTS.md), subordinate to root [../../AGENTS.md](../../AGENTS.md).

## Interface

- **Package identity & entrypoint:** `[package.json:name="mobile"]`, `[package.json:version="1.0.0"]`, `[package.json:private=true]`, entrypoint `[package.json:main="expo-router/entry"]`.
- **Core runtime & dev dependencies:** `[package.json:dependencies]` includes `@elumia/api-client` (`"workspace:*"`), `@supabase/supabase-js` (`"^2.120.0"`), `expo` (`"~58.1.0"`), `expo-image` (`"~58.0.19"`), `expo-linking` (`"~58.0.17"`), `expo-router` (`"~58.0.33"`), `expo-secure-store` (`"~58.0.4"`), `expo-splash-screen` (`"~58.0.15"`), `expo-status-bar` (`"~58.0.5"`), `expo-symbols` (`"~58.0.5"`), `react` (`"19.3.0"`), `react-dom` (`"19.3.0"`), `react-native` (`"0.88.1"`), `react-native-web` (`"~0.21.4"`), and Expo SDK 58 UI/system modules; `[package.json:devDependencies]` includes `@testing-library/react-native` (`"^14.1.1"`), `@types/jest` (`"30.0.0"`), `@types/react` (`"~19.3.0"`), `eslint` (`"^9.39.5"`), `eslint-config-expo` (`"~58.0.4"`), `jest` (`"~30.5.2"`), `jest-expo` (`"~58.0.16"`), and `typescript` (`"~6.0.3"`).
- **Package scripts (`[package.json:scripts]`):** `start` (`"expo start"`), `android` (`"expo start --android"`), `ios` (`"expo start --ios"`), `web` (`"expo start --web"`), `lint` (`"expo lint"`), and `test` (`"jest"`).
- **Environment template (`[.env.example]`):** `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `EXPO_PUBLIC_API_BASE_URL` (local `.env` is gitignored; never use a Supabase service-role key in client code).
- **Expo configuration (`[app.json]`):** `scheme = "elumia"`, `userInterfaceStyle = "automatic"`, `web.output = "single"` (SPA mode), plugins `["expo-router", ["expo-splash-screen", ...], "expo-secure-store"]`, and experimental flags `typedRoutes = true` and `reactCompiler = true`.
- **Lint, test, and TypeScript configuration:**
  - `[eslint.config.js]` — Flat config extending `eslint-config-expo/flat`, ignoring `dist/*`, and declaring Jest globals for test/setup files.
  - `[jest.config.js]` / `[jest.setup.ts]` — `jest-expo` preset with `@/*` path mapping, React Native / Expo / `@elumia` transform rules, synchronous `getItem`/`setItem` + async mocks on `expo-secure-store`, `expo-router` + `expo-router/js-tabs` mocks, and `expo-image` / `expo-symbols` / `expo-status-bar` mocks.
  - `[tsconfig.json]` — Extends `expo/tsconfig.base` with `strict = true` and path aliases `"@/*": ["./src/*"]`, `"@/assets/*": ["./assets/*"]`.
- **Application source layout (`src/`):**
  - `src/app/` — Expo Router layouts and screens: root `_layout.tsx` (`SafeAreaProvider` + `ThemeProvider` + `AuthProvider` + `ThemedRootContent` mounting `StatusBar`, `AppearanceProfileSync`, and `RootNavigationGuard` routing `Completed` sessions to `/(app)/home`), `index.tsx` (`/` bootstrap placeholder), `(auth)/` (`login.tsx`, `signup.tsx`, `verify-email.tsx`, `callback.tsx`, `forgot-password.tsx`, `reset-password.tsx`), `(onboarding)/profile-setup.tsx`, and `(app)/`:
    - `(app)/_layout.tsx` — `expo-router/js-tabs` `<Tabs>` navigator (`unstable_settings = { initialRouteName: 'home' }`) with `home` (`Home`) and `profile` (`Profile`) tabs (`expo-symbols` `SymbolView` icons), themed surfaces/tints, and centered desktop Web containment (`maxWidth: 520` when `Platform.OS === 'web' && width >= 640`).
    - `(app)/home.tsx` — Authenticated landing screen rendering the personalized welcome header (`UserAvatar`), account & preferences summary card (`locale`, `timezone`, `unit_system`, active `theme_mode`, active `accent_color`) with shortcut to `/(app)/profile`, and `"Workspace ready"` status card.
    - `(app)/profile.tsx` — Account profile, Avatar Studio (`UserAvatar` preview, 6 DiceBear style chips, `"Regenerate"` opaque seed action), Appearance controls (`theme_mode` 3-option radio group + `accent_color` 6-swatch radio group wired to live `previewAppearance`), regional/account inputs, and single-device sign-out.
  - `src/lib/` — `session-storage.ts` (thin `expo-secure-store` adapter on native, `window.localStorage` on web SPA), `supabase.ts` (`@supabase/supabase-js` client with PKCE, `detectSessionInUrl: Platform.OS === 'web'`, and native `AppState` auto-refresh lifecycle), and `api.ts` (`@elumia/api-client` configuration with Bearer request interceptor and local-sign-out `401` response listener without custom refresh-retry races).
  - `src/features/auth/` — `AuthProvider.tsx` (explicit 6-state machine: `Bootstrapping`, `Unauthenticated`, `PasswordRecovery`, `NetworkError`, `NeedsProfile`, `Completed`), `deep-links.ts` (PKCE callback/recovery link parsing & web URL scrubbing), `device-defaults.ts` (device locale/timezone pre-fill), and unit/component tests in `__tests__/`.
  - `src/features/theme/` — `tokens.ts` (WCAG 2.1 AA light/dark base palettes + 6 `AccentColor` presets aligned to `ProfileResponse['theme_mode']` / `ProfileResponse['accent_color']`), `appearance-storage.ts` (synchronous `elumia.appearance.v1` cache via `SecureStore.getItem`/`setItem` on native and `window.localStorage` on Web, cleared via `clearCachedAppearance()`), `ThemeProvider.tsx` (`useTheme()`, `previewAppearance`, `commitAppearance`, `resetAppearance`, non-null `DEFAULT_THEME_CONTEXT_VALUE`), and `__tests__/ThemeProvider.test.tsx`.
  - `src/features/profile/` — `avatar.ts` (`DICEBEAR_STYLES`, `DEFAULT_DICEBEAR_STYLE`, `buildDiceBearAvatarUrl`, `parseDiceBearAvatarUrl`, `generateClientAvatarSeed`, Unicode code-point-safe `extractDisplayInitials`), plus `__tests__/avatar.test.tsx`, `__tests__/home-shell.test.tsx`, and `__tests__/profile-flow.test.tsx`.
  - `src/components/` — Themed UI primitives consuming `useTheme()`: `ErrorBanner.tsx`, `FormField.tsx`, `ScreenContainer.tsx`, and `UserAvatar.tsx` (`expo-image` with `cachePolicy="memory-disk"`, zero-layout-shift circular container, and deterministic initials fallback on load/error/offline).
- **Local operational rules:** [AGENTS.md](./AGENTS.md) (area specialization of [../../AGENTS.md](../../AGENTS.md)).

## Invariants

- **Strict typing & React Compiler compliance:** TypeScript strict mode is enabled (`[tsconfig.json:compilerOptions.strict=true]`) and `app.json` enables `reactCompiler = true`.
- **Continuous Native Generation (CNG):** native folders are generated and gitignored (`[.gitignore:/ios]`, `[.gitignore:/android]`); never manually create or edit `ios/` or `android/` — configure native behavior exclusively through `app.json` and config plugins (`[AGENTS.md]`, `[../../AGENTS.md]`).
- **Expo Router boundary:** all routes live under `src/app/` (screen files and `_layout.tsx` navigators), while components, features, hooks, and utilities stay outside `src/app/` (`[AGENTS.md]`, `[../../AGENTS.md]`). The authenticated Home tab lives at `(app)/home.tsx` (`/home`) so it never collides with `src/app/index.tsx` (`/`).
- **Auth, appearance cache & media contracts (`ADR-0002`):**
  - Uses Supabase publishable key only; never calls PostgREST for `app.profiles` (all profile operations go through `@elumia/api-client` -> `apps/api/`).
  - No custom `401` refresh-retry interceptor (relies on `supabase-js` auto-refresh; on `401`, executes `supabase.auth.signOut({ scope: 'local' })` and transitions to `Unauthenticated`).
  - Transient network / `503` bootstrap errors transition to `NetworkError` while preserving the persisted session and cached appearance for retry.
  - Local appearance preferences (`elumia.appearance.v1`) are stored separately from the Supabase Auth session JSON blob (preserving Android's 2048-byte `SecureStore` ceiling), hydrate synchronously on frame 0, and are cleared when `AuthProvider` transitions to `Unauthenticated`.
  - Avatar images load client-side as DiceBear `9.x` raster PNGs (`size=128`) with opaque PII-free seeds and offline initials fallback; pre-production Web hosting CSP must permit `img-src 'self' data: https://api.dicebear.com` (manual binary uploads remain deferred).
- **Workspace build prerequisite:** `@elumia/api-client` (`packages/api-client/dist/`) must be built via `pnpm --filter @elumia/api-client run build` before running typecheck, lint, tests, or Metro on a fresh clone.
- **Dependency governance:** locked to `pnpm` at the root (`[../../package.json:packageManager="pnpm@12.23.0"]`); never introduce `package-lock.json` or `yarn.lock`, and install Expo SDK-compatible packages via `npx expo install <package>` only after explicit human approval (`[AGENTS.md]`, `[../../AGENTS.md]`).

## Side Effects

- Network requests to `EXPO_PUBLIC_SUPABASE_URL` (Supabase Auth signup, login, PKCE code exchange, password reset, local sign-out), `EXPO_PUBLIC_API_BASE_URL` (`GET /v1/me`, `PUT /v1/me/profile`), and `https://api.dicebear.com/9.x/.../png` (direct client-side avatar PNG fetches cached via `expo-image` `memory-disk`).
- Persists Supabase auth sessions and `elumia.appearance.v1` preferences in `expo-secure-store` (iOS/Android) or `window.localStorage` (Web SPA), registers native `AppState` foreground/background listeners, and scrubs auth query/hash parameters from Web URLs via `window.history.replaceState`.
- Running `pnpm --filter mobile run start|web|android|ios` starts the local Metro/Expo dev server.

## Verification

Ensure `packages/api-client/dist/` is built first on a fresh clone (`pnpm --filter @elumia/api-client run build`). From the repository root (or equivalently inside `apps/mobile/`):

- TypeScript static typecheck (on a fresh clone where gitignored `expo-env.d.ts` has not been generated yet, run `npx expo customize tsconfig.json` inside `apps/mobile/` once first):
  ```bash
  pnpm run typecheck:mobile
  ```
- ESLint flat-config check:
  ```bash
  pnpm run lint:mobile
  ```
- Jest (`jest-expo` + React Native Testing Library) unit and component test suite:
  ```bash
  pnpm --filter mobile run test
  ```
