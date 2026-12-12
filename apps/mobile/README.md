# mobile (`apps/mobile`)

## Overview

Workspace package for the cross-platform mobile (iOS, Android) and web SPA client of `ProjectElumia` (`apps/mobile/`), built on Expo SDK 58, React Native 0.88, React 19.3, Expo Router, and TypeScript 6. Implements the V1 Authentication, Onboarding, and Account Profile vertical slice per [../../docs/designs/features/v1-auth-onboarding-profile.md](../../docs/designs/features/v1-auth-onboarding-profile.md) and [../../docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md](../../docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md). Area-specific operational instructions are defined in [AGENTS.md](./AGENTS.md), subordinate to root [../../AGENTS.md](../../AGENTS.md).

## Interface

- **Package identity & entrypoint:** `[package.json:name="mobile"]`, `[package.json:version="1.0.0"]`, `[package.json:private=true]`, entrypoint `[package.json:main="expo-router/entry"]`.
- **Core runtime & dev dependencies:** `[package.json:dependencies]` includes `@elumia/api-client` (`"workspace:*"`), `@supabase/supabase-js` (`"^2.120.0"`), `expo` (`"~58.1.0"`), `expo-linking` (`"~58.0.17"`), `expo-router` (`"~58.0.33"`), `expo-secure-store` (`"~58.0.4"`), `expo-splash-screen` (`"~58.0.15"`), `react` (`"19.3.0"`), `react-dom` (`"19.3.0"`), `react-native` (`"0.88.1"`), `react-native-web` (`"~0.21.4"`), and Expo SDK 58 UI/system modules; `[package.json:devDependencies]` includes `@testing-library/react-native` (`"^14.1.1"`), `@types/jest` (`"30.0.0"`), `@types/react` (`"~19.3.0"`), `eslint` (`"^9.39.5"`), `eslint-config-expo` (`"~58.0.4"`), `jest` (`"~30.5.2"`), `jest-expo` (`"~58.0.16"`), and `typescript` (`"~6.0.3"`).
- **Package scripts (`[package.json:scripts]`):** `start` (`"expo start"`), `android` (`"expo start --android"`), `ios` (`"expo start --ios"`), `web` (`"expo start --web"`), `lint` (`"expo lint"`), and `test` (`"jest"`).
- **Environment template (`[.env.example]`):** `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `EXPO_PUBLIC_API_BASE_URL` (local `.env` is gitignored; never use a Supabase service-role key in client code).
- **Expo configuration (`[app.json]`):** `scheme = "elumia"`, `web.output = "single"` (SPA mode), plugins `["expo-router", ["expo-splash-screen", ...], "expo-secure-store"]`, and experimental flags `typedRoutes = true` and `reactCompiler = true`.
- **Lint, test, and TypeScript configuration:**
  - `[eslint.config.js]` — Flat config extending `eslint-config-expo/flat`, ignoring `dist/*`, and declaring Jest globals for test/setup files.
  - `[jest.config.js]` / `[jest.setup.ts]` — `jest-expo` preset with `@/*` path mapping and React Native / Expo / `@elumia` transform rules.
  - `[tsconfig.json]` — Extends `expo/tsconfig.base` with `strict = true` and path aliases `"@/*": ["./src/*"]`, `"@/assets/*": ["./assets/*"]`.
- **Application source layout (`src/`):**
  - `src/app/` — Expo Router layouts and screens: root `_layout.tsx` (`SafeAreaProvider` + `AuthProvider` + `RootNavigationGuard`), `index.tsx`, `(auth)/` (`login.tsx`, `signup.tsx`, `verify-email.tsx`, `callback.tsx`, `forgot-password.tsx`, `reset-password.tsx`), `(onboarding)/profile-setup.tsx`, and `(app)/profile.tsx`.
  - `src/lib/` — `session-storage.ts` (thin `expo-secure-store` adapter on native, `window.localStorage` on web SPA), `supabase.ts` (`@supabase/supabase-js` client with PKCE, `detectSessionInUrl: Platform.OS === 'web'`, and native `AppState` auto-refresh lifecycle), and `api.ts` (`@elumia/api-client` configuration with Bearer request interceptor and local-sign-out `401` response listener without custom refresh-retry races).
  - `src/features/auth/` — `AuthProvider.tsx` (explicit 6-state machine: `Bootstrapping`, `Unauthenticated`, `PasswordRecovery`, `NetworkError`, `NeedsProfile`, `Completed`), `deep-links.ts` (PKCE callback/recovery link parsing & web URL scrubbing), `device-defaults.ts` (device locale/timezone pre-fill), and unit/component tests in `__tests__/`.
  - `src/features/profile/__tests__/profile-flow.test.tsx` — Component flow tests for onboarding and account profile editing.
  - `src/components/` — Reusable UI primitives (`ErrorBanner.tsx`, `FormField.tsx`, `ScreenContainer.tsx`).
- **Local operational rules:** [AGENTS.md](./AGENTS.md) (area specialization of [../../AGENTS.md](../../AGENTS.md)).

## Invariants

- **Strict typing & React Compiler compliance:** TypeScript strict mode is enabled (`[tsconfig.json:compilerOptions.strict=true]`) and `app.json` enables `reactCompiler = true`.
- **Continuous Native Generation (CNG):** native folders are generated and gitignored (`[.gitignore:/ios]`, `[.gitignore:/android]`); never manually create or edit `ios/` or `android/` — configure native behavior exclusively through `app.json` and config plugins (`[AGENTS.md]`, `[../../AGENTS.md]`).
- **Expo Router boundary:** all routes live under `src/app/` (screen files and `_layout.tsx` navigators), while components, features, hooks, and utilities stay outside `src/app/` (`[AGENTS.md]`, `[../../AGENTS.md]`).
- **Auth & session contract (`ADR-0002`):**
  - Uses Supabase publishable key only; never calls PostgREST for `app.profiles` (all profile operations go through `@elumia/api-client` -> `apps/api/`).
  - No custom `401` refresh-retry interceptor (relies on `supabase-js` auto-refresh; on `401`, executes `supabase.auth.signOut({ scope: 'local' })` and transitions to `Unauthenticated`).
  - Transient network / `503` bootstrap errors transition to `NetworkError` while preserving the persisted session for retry.
- **Workspace build prerequisite:** `@elumia/api-client` (`packages/api-client/dist/`) must be built via `pnpm --filter @elumia/api-client run build` before running typecheck, lint, tests, or Metro on a fresh clone.
- **Dependency governance:** locked to `pnpm` at the root (`[../../package.json:packageManager="pnpm@12.23.0"]`); never introduce `package-lock.json` or `yarn.lock`, and install Expo SDK-compatible packages via `npx expo install <package>` only after explicit human approval (`[AGENTS.md]`, `[../../AGENTS.md]`).

## Side Effects

- Network requests to `EXPO_PUBLIC_SUPABASE_URL` (Supabase Auth signup, login, PKCE code exchange, password reset, local sign-out) and `EXPO_PUBLIC_API_BASE_URL` (`GET /v1/me`, `PUT /v1/me/profile`).
- Persists Supabase auth sessions in `expo-secure-store` (iOS/Android) or `window.localStorage` (Web SPA), registers native `AppState` foreground/background listeners, and scrubs auth query/hash parameters from Web URLs via `window.history.replaceState`.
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
