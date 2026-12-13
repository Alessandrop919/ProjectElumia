# TASK-0005: Mobile Starter Reset, Expo/Jest Config, Supabase & API Client Infrastructure, and `AuthProvider` State Machine

- **ID:** `TASK-0005`
- **Tracking Issue:** `#8`
- **Parent User Story:** [US-0001](../../../../requirements/user-stories/US-0001-auth-onboarding-profile.md) (`#3`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** [TASK-0004](TASK-0004-api-client-openapi-codegen-build.md) (`#7`), [ADR-0002](../../../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

## Technical Objective

Implement the client foundation of Wave 4 ([v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md)): remove the temporary `create-expo-app` demo starter files and unused demo assets, configure `apps/mobile/app.json` (`web.output: "single"`, `scheme: "elumia"`), install approved Expo SDK 58 and Jest testing packages via `npx expo install` plus workspace dependency `@elumia/api-client`, configure `jest-expo` and ESLint v9 flat-config test overrides, implement platform session storage (`expo-secure-store` / `window.localStorage`), Supabase PKCE client + `AppState` auto-refresh, `@elumia/api-client` Bearer/`401` interceptors, deep-link code extraction, device locale/timezone defaults, and the React Compiler-compliant 6-state `AuthProvider`, verified by unit tests.

## File Scope

- **Files to read before starting:**
  - [AGENTS.md](../../../../../AGENTS.md) and [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md) *(mandatory: check Expo SDK 58 version in `apps/mobile/package.json` and consult matching Expo v58 docs before touching Expo APIs)*
  - [apps/mobile/README.md](../../../../../apps/mobile/README.md)
  - [v1-auth-onboarding-profile.md](../../../../designs/features/v1-auth-onboarding-profile.md) (Cross-Platform Client + Wave 4 items 17–21 & 24)
  - [ADR-0002-session-persistence-web-client-contract.md](../../../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md)
  - `apps/mobile/package.json`, `apps/mobile/app.json`, `apps/mobile/tsconfig.json`, `apps/mobile/eslint.config.js`
  - `packages/api-client/package.json`, `packages/api-client/src/index.ts`
- **Files to create / modify / delete:**
  - **Delete (temporary demo starter files and assets):**
    - `apps/mobile/scripts/reset-project.js`
    - `apps/mobile/src/global.css`, `apps/mobile/src/app/explore.tsx`
    - `apps/mobile/src/components/animated-icon.module.css`, `apps/mobile/src/components/animated-icon.tsx`, `apps/mobile/src/components/animated-icon.web.tsx`, `apps/mobile/src/components/app-tabs.tsx`, `apps/mobile/src/components/app-tabs.web.tsx`, `apps/mobile/src/components/external-link.tsx`, `apps/mobile/src/components/hint-row.tsx`, `apps/mobile/src/components/themed-text.tsx`, `apps/mobile/src/components/themed-view.tsx`, `apps/mobile/src/components/web-badge.tsx`, `apps/mobile/src/components/ui/collapsible.tsx`
    - `apps/mobile/src/constants/theme.ts`, `apps/mobile/src/hooks/use-color-scheme.ts`, `apps/mobile/src/hooks/use-color-scheme.web.ts`, `apps/mobile/src/hooks/use-theme.ts`
    - `apps/mobile/assets/images/expo-badge-white.png`, `apps/mobile/assets/images/expo-badge.png`, `apps/mobile/assets/images/expo-logo.png`, `apps/mobile/assets/images/logo-glow.png`, `apps/mobile/assets/images/react-logo.png`, `apps/mobile/assets/images/react-logo@2x.png`, `apps/mobile/assets/images/react-logo@3x.png`, `apps/mobile/assets/images/tutorial-web.png`, `apps/mobile/assets/images/tabIcons/explore.png`, `apps/mobile/assets/images/tabIcons/explore@2x.png`, `apps/mobile/assets/images/tabIcons/explore@3x.png`, `apps/mobile/assets/images/tabIcons/home.png`, `apps/mobile/assets/images/tabIcons/home@2x.png`, `apps/mobile/assets/images/tabIcons/home@3x.png` *(retaining `icon.png`, `favicon.png`, `splash-icon.png`, `android-icon-*.png`, and `assets/expo.icon/`)*
  - **Modify:**
    - `apps/mobile/app.json`
    - `apps/mobile/package.json`
    - `pnpm-lock.yaml`
    - `apps/mobile/eslint.config.js`
    - `apps/mobile/src/app/_layout.tsx` & `apps/mobile/src/app/index.tsx` *(replace removed starter imports with minimal valid `<Slot />` / placeholder screen so `tsc --noEmit` and `expo lint` pass standalone prior to full route screens in `TASK-0006`)*
  - **Create:**
    - `apps/mobile/.env.example`
    - `apps/mobile/jest.config.js`
    - `apps/mobile/jest.setup.ts`
    - `apps/mobile/src/lib/session-storage.ts`
    - `apps/mobile/src/lib/supabase.ts`
    - `apps/mobile/src/lib/api.ts`
    - `apps/mobile/src/features/auth/deep-links.ts`
    - `apps/mobile/src/features/auth/device-defaults.ts`
    - `apps/mobile/src/features/auth/AuthProvider.tsx`
    - `apps/mobile/src/features/auth/__tests__/deep-links.test.ts`
    - `apps/mobile/src/features/auth/__tests__/AuthProvider.test.tsx`
- **Files NOT to touch:**
  - `apps/mobile/ios/**` or `apps/mobile/android/**` (never create/edit manually per CNG rules in `apps/mobile/AGENTS.md`), `supabase/**`, `apps/api/**`, `packages/api-client/**`, `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`.

## Execution Plan

1. **Ensure `@elumia/api-client` `dist/` is built & remove temporary starter files:**
   - Verify `packages/api-client/dist/` exists (`pnpm --filter @elumia/api-client run build` if needed).
   - Delete the exact list of temporary `create-expo-app` demo files and unused demo assets above, and replace `apps/mobile/src/app/_layout.tsx` and `apps/mobile/src/app/index.tsx` with a minimal valid Expo Router `<Slot />` layout and placeholder root view.
2. **Update `apps/mobile/app.json` & create `apps/mobile/.env.example`:**
   - Set `"scheme": "elumia"` and `"web": { "output": "single" }` (retaining `"name": "mobile"` and `"slug": "mobile"`).
   - Create `apps/mobile/.env.example` documenting `EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<local_publishable_key>`, and `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8000` (never commit `.env`).
3. **Install approved dependencies & configure Jest + ESLint:**
   - Remove `"reset-project"` from `apps/mobile/package.json` and add `"test": "jest"`.
   - From `apps/mobile/`, install SDK-compatible packages using `npx expo install @supabase/supabase-js expo-secure-store` and dev/test packages using `npx expo install -- -D jest-expo @testing-library/react-native jest @types/jest` (retaining `"expo-secure-store"` in `app.json` `plugins` if added). Ensure no `package-lock.json` or `yarn.lock` is created.
   - From repository root, link `@elumia/api-client` via `pnpm --filter mobile add @elumia/api-client@workspace:*`.
   - Create `apps/mobile/jest.config.js` (`preset: 'jest-expo'`, `@/*` moduleNameMapper, `setupFilesAfterEnv: ['<rootDir>/jest.setup.ts']`) and `apps/mobile/jest.setup.ts`.
   - Update `apps/mobile/eslint.config.js` with an ESLint v9 flat-config block for `['**/*.test.{ts,tsx}', 'jest.setup.ts', 'jest.config.js']` declaring Jest `languageOptions.globals` with zero new ESLint packages.
4. **Implement Client Infrastructure (`apps/mobile/src/lib/`):**
   - `session-storage.ts`: thin `expo-secure-store` adapter on native (`Platform.OS !== 'web'`, surfacing storage errors, no preemptive chunking) and `window.localStorage` adapter on Web.
   - `supabase.ts`: initialize `@supabase/supabase-js` (`autoRefreshToken: true`, `persistSession: true`, `flowType: 'pkce'`, `detectSessionInUrl: Platform.OS === 'web'`) and register `AppState` foreground/background `startAutoRefresh()` / `stopAutoRefresh()` listener on native.
   - `api.ts`: configure the generated `@elumia/api-client` client with `EXPO_PUBLIC_API_BASE_URL`, a Bearer token request interceptor reading `supabase.auth.getSession()`, and a `401` response handler hook that triggers `supabase.auth.signOut({ scope: 'local' })` (no custom `401` refresh-retry interceptor).
5. **Implement Auth Helpers & State Machine (`apps/mobile/src/features/auth/`):**
   - `deep-links.ts`: parse `elumia://callback` and `elumia://reset-password` URLs via `expo-linking` to extract PKCE `code` / error query parameters cleanly.
   - `device-defaults.ts`: detect default `locale` (fallback `"en"`), `timezone` via `Intl.DateTimeFormat().resolvedOptions().timeZone` (fallback `"UTC"`), and `unit_system` (`"metric"`).
   - `AuthProvider.tsx`: React 19 / React Compiler-compliant provider (no ref reads or writes during render) implementing the 6 states (`Bootstrapping`, `Unauthenticated`, `PasswordRecovery`, `NetworkError`, `NeedsProfile`, `Completed`), `GET /v1/me` profile projection, `enterPasswordRecovery()` / `PASSWORD_RECOVERY` listener, bootstrap-only `NetworkError` preservation with `retryBootstrap()`, `refreshMe()` / profile state update helper after `PUT /v1/me/profile`, Web URL query/hash scrubbing via `window.history.replaceState`, and `signOutLocal()` (`supabase.auth.signOut({ scope: 'local' })`).
6. **Write Unit Tests (`apps/mobile/src/features/auth/__tests__/`):**
   - `deep-links.test.ts`: test PKCE `code` extraction, route matching (`/callback`, `/reset-password`), and missing/error parameter handling.
   - `AuthProvider.test.tsx`: test transitions across `Bootstrapping` -> `Unauthenticated` / `NeedsProfile` / `Completed`, bootstrap `503`/network failure -> `NetworkError` (preserving session) + retry recovery, `401` response -> `signOut({ scope: 'local' })` -> `Unauthenticated`, explicit `PasswordRecovery` mode entry + local sign-out exit, and single-device sign-out.

## Verification and Test Plan

- **Commands to run (from repository root):**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:**
  - `tsc --noEmit`, `expo lint` (including React Compiler ESLint rules), and `jest` unit suites pass with zero errors or warnings; no `package-lock.json` or `yarn.lock` exists.
  - Covers `US-0001` `AC-1`, `AC-2`, `AC-3`, `AC-5`, and `AC-6` client state machine, storage, and deep-link logic.

## Security and Data Impact

- **Data / Auth / Storage:** Uses only `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (zero `service_role` exposure), persists native tokens in `expo-secure-store`, scrubs Web auth callback parameters from browser history, and enforces `scope: 'local'` on sign-out and `401` session invalidation.
- **Dependencies introduced:** `@supabase/supabase-js`, `expo-secure-store` (runtime via `npx expo install`), `jest-expo`, `@testing-library/react-native`, `jest`, `@types/jest` (dev via `npx expo install -- -D`), and `@elumia/api-client@workspace:*` (`pnpm`), approved by the user on `2026-12-12`.

## Risks and Rollback

- **Known risks:** Running `npx expo install` inside a `pnpm` monorepo can occasionally write a stray `package-lock.json` if npm is invoked instead of pnpm; verify `git status` and ensure `pnpm-lock.yaml` is the sole lockfile per [AGENTS.md](../../../../../AGENTS.md). Also verify React Compiler ESLint rules (`eslint-plugin-react-compiler` via `eslint-config-expo`) pass on `AuthProvider.tsx`.
- **Rollback strategy:** `git checkout -- apps/mobile pnpm-lock.yaml && pnpm install` and delete untracked files created under `apps/mobile/`.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- `[x]` Independent review completed: `PASS` (isolated reviewer verified starter reset, Expo/Jest/ESLint config, security compliance, React Compiler compliance, 6-state `AuthProvider`, and 17 passing tests).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md).
