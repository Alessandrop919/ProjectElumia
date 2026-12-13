# TASK-0013: Mobile `ThemeProvider`, Synchronous Appearance Cache, `UserAvatar`, and Global Screen Theming

- **ID:** `TASK-0013`
- **Tracking Issue:** `#19`
- **Parent User Story:** [US-0002](../../../../requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`#15`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** [TASK-0012](TASK-0012-api-client-v1-1-openapi-codegen-build.md) (`#18`)

## Technical Objective

Implement Wave 4a of [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md): build the WCAG 2.1 AA-verified theme token engine (`light`/`dark` + 6 curated accent presets), synchronous zero-flash local appearance cache (`elumia.appearance.v1` via `expo-secure-store` on native and `window.localStorage` on Web), `ThemeProvider` + `AppearanceProfileSync` bridge, DiceBear `9.x` client helpers, and `expo-image`-backed `UserAvatar` component with deterministic offline initials fallback; migrate shared components and existing root/auth/onboarding screens to `useTheme()`, update Jest mocks and `MeResponse` test fixtures, and add dedicated unit/component tests.

## File Scope

- **Files to read before starting:**
  - [AGENTS.md](../../../../../AGENTS.md) and [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - `apps/mobile/README.md`
  - [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md) (Cross-Platform Client Architecture Sections 1–3 + Wave 4a)
  - [ADR-0002-session-persistence-web-client-contract.md](../../../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md)
  - [US-0002-app-shell-avatar-theme.md](../../../../requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`AC-4`, `AC-5`, `AC-6`)
  - `apps/mobile/package.json`, `apps/mobile/app.json`, `apps/mobile/jest.setup.ts`
  - `packages/api-client/src/generated/types.gen.ts`
  - `apps/mobile/src/components/ScreenContainer.tsx`, `FormField.tsx`, `ErrorBanner.tsx`
  - `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/app/index.tsx`, `apps/mobile/src/app/(onboarding)/profile-setup.tsx`, `apps/mobile/src/app/(auth)/*.tsx`
  - `apps/mobile/src/features/auth/__tests__/AuthProvider.test.tsx`, `apps/mobile/src/features/auth/__tests__/auth-screens.test.tsx`, `apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx`
- **Files to create / modify:**
  - `apps/mobile/src/features/theme/tokens.ts` (create)
  - `apps/mobile/src/features/theme/appearance-storage.ts` (create)
  - `apps/mobile/src/features/theme/ThemeProvider.tsx` (create)
  - `apps/mobile/src/features/profile/avatar.ts` (create)
  - `apps/mobile/src/components/UserAvatar.tsx` (create)
  - `apps/mobile/src/components/ScreenContainer.tsx` (modify)
  - `apps/mobile/src/components/FormField.tsx` (modify)
  - `apps/mobile/src/components/ErrorBanner.tsx` (modify)
  - `apps/mobile/src/app/_layout.tsx` (modify — wrap with `ThemeProvider`, mount `<StatusBar />` and `AppearanceProfileSync`, migrate styles to `useTheme()`; keep `router.replace('/(app)/profile')` in this task until `home.tsx` is created in `TASK-0014` so `typedRoutes` `tsc --noEmit` stays green)
  - `apps/mobile/src/app/index.tsx` (modify)
  - `apps/mobile/src/app/(onboarding)/profile-setup.tsx` (modify)
  - `apps/mobile/src/app/(auth)/login.tsx`, `signup.tsx`, `verify-email.tsx`, `forgot-password.tsx`, `reset-password.tsx`, `callback.tsx` (modify)
  - `apps/mobile/jest.setup.ts` (modify)
  - `apps/mobile/src/features/auth/__tests__/AuthProvider.test.tsx` (modify — add 3 new `ProfileResponse` fields to `COMPLETED_ME`)
  - `apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx` (modify — add 3 new `ProfileResponse` fields to `COMPLETED_ME` and `UPDATED_ME`)
  - `apps/mobile/src/features/theme/__tests__/ThemeProvider.test.tsx` (create)
  - `apps/mobile/src/features/profile/__tests__/avatar.test.tsx` (create)
- **Files NOT to touch:**
  - `apps/mobile/package.json`, `apps/mobile/app.json`, `apps/mobile/src/app/(app)/**` (owned by `TASK-0014`), `apps/api/**`, `packages/api-client/**`, `supabase/**`, `pnpm-lock.yaml`, `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`.

## Execution Plan

1. **Create theme token & synchronous persistence modules (`src/features/theme/`):**
   - In `tokens.ts`, export `type ThemeMode = ProfileResponse['theme_mode']`, `type AccentColor = ProfileResponse['accent_color']`, `THEME_MODES`, `ACCENT_COLOR_PRESETS`, and `resolveThemeColors(resolvedScheme, accentColor)` using the exact WCAG 2.1 AA-verified hex tokens from [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md) (including `onDanger` for `ErrorBanner` retry buttons and `textSecondary` for non-disabled captions on `surfaceMuted`).
   - In `appearance-storage.ts`, implement `readCachedAppearance()` (`window.localStorage.getItem('elumia.appearance.v1')` on Web, synchronous `SecureStore.getItem('elumia.appearance.v1')` on native inside `try/catch` with strict schema validation and `{ themeMode: 'system', accentColor: 'indigo' }` fallback), `writeCachedAppearance(...)` (`localStorage.setItem` / `SecureStore.setItem`), and `clearCachedAppearance()` (`localStorage.removeItem` / `SecureStore.deleteItemAsync`).
   - In `ThemeProvider.tsx`, provide a non-null `DEFAULT_THEME_CONTEXT_VALUE` on `ThemeContext` (so isolated tests without `<ThemeProvider>` never crash), hydrate initial state synchronously via `useState(() => readCachedAppearance())`, combine `themeMode` with `useColorScheme()` into `resolvedScheme`, and expose `{ themeMode, accentColor, resolvedScheme, colors, previewAppearance, commitAppearance, resetAppearance }` via `useTheme()` (100% React 19 / React Compiler compliant — no render-time ref reads or mutations).
2. **Create DiceBear client helpers & `UserAvatar` component (`src/features/profile/avatar.ts`, `src/components/UserAvatar.tsx`):**
   - Implement `DICEBEAR_STYLES` (`bottts-neutral`, `lorelei`, `pixel-art`, `thumbs`, `shapes`, `identicon`), `DEFAULT_DICEBEAR_STYLE`, `buildDiceBearAvatarUrl`, `parseDiceBearAvatarUrl`, `generateClientAvatarSeed` (16-char opaque alphanumeric token, zero PII), and `extractDisplayInitials` (Unicode code-point-safe via `Array.from`, first + last word initials for `>= 2` words, 1 char for `1` word, `"?"` for empty).
   - Implement `UserAvatar.tsx` using `expo-image` (`cachePolicy="memory-disk"`, default `size = 48`), fixed circular dimensions, `loadedUri` / `failedUri` state (no `useEffect` state-reset anti-pattern), unmounting initials on `onLoad` (preventing letter bleed-through behind transparent PNGs), and rendering deterministic initials fallback on `onError` or empty URI with guarded `testID` suffixes (`-image`, `-initials`, `-fallback`).
3. **Migrate shared components, `RootLayout`, and existing auth/onboarding screens to `useTheme()`:**
   - Update `ScreenContainer.tsx`, `FormField.tsx`, `ErrorBanner.tsx` (`onDanger` retry label), `src/app/index.tsx`, `src/app/(onboarding)/profile-setup.tsx`, and `src/app/(auth)/{login,signup,verify-email,forgot-password,reset-password,callback}.tsx` to consume `useTheme()` colors (preserving all existing `testID`s and behavior).
   - In `src/app/_layout.tsx`, wrap the tree in `<ThemeProvider>`, render `<StatusBar style={resolvedScheme === 'dark' ? 'light' : 'dark'} />` (`expo-status-bar`), mount `AppearanceProfileSync` (calling `commitAppearance` when `me?.profile` updates and `resetAppearance` whenever `status === 'Unauthenticated'`, while preserving cached theme during `'Bootstrapping'` and `'NetworkError'`), and keep `router.replace('/(app)/profile')` until `TASK-0014` creates `(app)/home.tsx`.
4. **Update Jest mocks, align `MeResponse` fixtures, and write unit/component tests:**
   - Update `apps/mobile/jest.setup.ts`: add synchronous `getItem` and `setItem` backed by the in-memory `Map` to the `expo-secure-store` mock; add `navigate: jest.fn()` to `router` / `useRouter` and `Tabs` to `'expo-router'`, plus mock `'expo-router/js-tabs'`, `'expo-image'`, `'expo-symbols'`, and `'expo-status-bar'`.
   - Populate `avatar_url`, `theme_mode`, and `accent_color` on `COMPLETED_ME` / `UPDATED_ME` in `AuthProvider.test.tsx` and `profile-flow.test.tsx`.
   - Create `ThemeProvider.test.tsx` (asserting WCAG 2.1 AA `>= 4.5:1` luminance contrast across all 6 accent presets + `onDanger` in both light and dark modes, synchronous cold-start cache hydration, live `previewAppearance`, `commitAppearance`, and `Unauthenticated` reset) and `avatar.test.tsx` (URL builder/parser, Unicode initials, and `UserAvatar` `onLoad` vs. `onError` fallback).

## Verification and Test Plan

- **Commands to run (from repository root; build `@elumia/api-client` first if `dist/` is missing):**
  - `pnpm run lint:mobile`
  - `pnpm run typecheck:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:**
  - `expo lint` and `tsc --noEmit` pass with zero errors or React Compiler warnings.
  - All existing `US-0001` tests (`AuthProvider.test.tsx`, `auth-screens.test.tsx`, `deep-links.test.ts`, `profile-flow.test.tsx`) plus new `ThemeProvider.test.tsx` and `avatar.test.tsx` pass in `jest-expo`.
  - Covers `US-0002` `AC-4` (offline initials fallback), `AC-5` (WCAG AA tokens + synchronous local cache), and `AC-6` (`US-0001` non-regression).

## Security and Data Impact

- **Data / Auth / Storage:** Stores only `{ themeMode, accentColor }` (~50 bytes, non-secret) under dedicated key `elumia.appearance.v1` in `expo-secure-store` (native) / `window.localStorage` (Web), keeping the Supabase session JSON blob untouched and clearing `elumia.appearance.v1` whenever `Unauthenticated`. Client avatar seeds contain zero PII.
- **Dependencies introduced:** `none` (uses already-installed `expo-image`, `expo-secure-store`, `expo-status-bar`, `jest-expo`, and `@testing-library/react-native`).

## Risks and Rollback

- **Known risks:** Calling `router.replace('/(app)/home')` before `(app)/home.tsx` exists would fail `typedRoutes` `tsc --noEmit` — strictly defer that 1-line route change to `TASK-0014`. Ensure `expo-image` mock in `jest.setup.ts` forwards `testID`, `onLoad`, and `onError` props cleanly so RNTL tests can trigger both callbacks.
- **Rollback strategy:** Restore modified files via `git checkout -- apps/mobile/` and remove newly created `apps/mobile/src/features/theme/`, `apps/mobile/src/features/profile/avatar.ts`, `apps/mobile/src/features/profile/__tests__/avatar.test.tsx`, and `apps/mobile/src/components/UserAvatar.tsx`.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion (pending final Human Gate: commit / push / PR).
- `[x]` Independent review completed: `APPROVED` (2026-12-13, isolated Standard-tier `flash` reviewer; 0 blocking findings; `lint:mobile`, `typecheck:mobile`, and 6 suites / 46 Jest tests verified green).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md) (`2026-12-13`).
