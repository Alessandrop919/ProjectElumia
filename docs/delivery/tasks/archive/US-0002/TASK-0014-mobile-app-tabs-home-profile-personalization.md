# TASK-0014: Unified `(app)` Tab Shell (`Home` + `Profile`), `Home` Screen, Avatar/Theme Controls, and RNTL Tests

- **ID:** `TASK-0014`
- **Tracking Issue:** `#20`
- **Parent User Story:** [US-0002](../../../../requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`#15`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** [TASK-0013](TASK-0013-mobile-theme-provider-avatar-global-theming.md) (`#19`)

## Technical Objective

Implement Wave 4b of [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md): replace the minimal `(app)` `<Stack>` with the unified cross-platform bottom `<Tabs>` shell (`home` and `profile` tabs, centered and width-contained on desktop Web), switch `RootNavigationGuard`'s default `Completed` destination to `'/(app)/home'`, create the authenticated `Home` screen (`UserAvatar` + greeting, preferences summary card with shortcut to `Profile`, and "Workspace ready" status card), enhance `Profile` with the DiceBear `9.x` Avatar Studio and live `theme_mode` / `accent_color` controls persisted via `PUT /v1/me/profile`, and verify all flows with `jest-expo` + React Native Testing Library.

## File Scope

- **Files to read before starting:**
  - [AGENTS.md](../../../../../AGENTS.md) and [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - `apps/mobile/README.md`
  - [v1-1-app-shell-avatar-theme.md](../../../../designs/features/v1-1-app-shell-avatar-theme.md) (Cross-Platform Client Architecture Section 4 + Wave 4b)
  - [US-0002-app-shell-avatar-theme.md](../../../../requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`AC-1`, `AC-2`, `AC-3`, `AC-4`, `AC-5`, `AC-6`)
  - `apps/mobile/src/features/theme/tokens.ts`, `apps/mobile/src/features/theme/ThemeProvider.tsx`
  - `apps/mobile/src/features/profile/avatar.ts`, `apps/mobile/src/components/UserAvatar.tsx`
  - `apps/mobile/src/app/_layout.tsx`
  - `apps/mobile/src/app/(app)/_layout.tsx`
  - `apps/mobile/src/app/(app)/profile.tsx`
  - `apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx`
- **Files to create / modify:**
  - `apps/mobile/src/app/(app)/home.tsx` (create)
  - `apps/mobile/src/app/(app)/_layout.tsx` (modify)
  - `apps/mobile/src/app/_layout.tsx` (modify — update `Completed` guard redirect from `'/(app)/profile'` to `'/(app)/home'`)
  - `apps/mobile/src/app/(app)/profile.tsx` (modify)
  - `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx` (create)
  - `apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx` (modify)
- **Files NOT to touch:**
  - `apps/mobile/package.json`, `apps/mobile/app.json`, `apps/mobile/src/app/(auth)/**`, `apps/mobile/src/app/(onboarding)/**`, `apps/api/**`, `packages/api-client/**`, `supabase/**`, `pnpm-lock.yaml`, `docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`.

## Execution Plan

1. **Create `apps/mobile/src/app/(app)/home.tsx` (`AC-2`):**
   - Render inside themed `ScreenContainer` (`testID="home-screen"`):
     - **Welcome Header:** `<UserAvatar avatarUrl={profile?.avatar_url} displayName={profile?.display_name ?? ''} size={56} testID="home-avatar" />`, personalized greeting (`Welcome back, <display_name>`), and signed-in email caption when `session?.user?.email` is present.
     - **Account & Preferences Summary Card (`testID="home-preferences-card"`):** Display active `Locale`, `Timezone`, `Units` (`Metric` / `Imperial`) from `me?.profile`, plus active `Theme` (`System` / `Light` / `Dark`) and `Accent` (swatch dot + label) from `useTheme()`, and a shortcut button `"Customize profile & appearance"` (`testID="home-open-profile-button"`, calling `useRouter().navigate('/(app)/profile')`).
     - **"Workspace ready" Status Card (`testID="home-workspace-ready-card"`):** Clean informational section confirming authenticated account isolation and synced preferences are active and ready for future product modules (zero unapproved domain entities or dead actions).
2. **Implement unified bottom tab shell in `apps/mobile/src/app/(app)/_layout.tsx` & update `src/app/_layout.tsx` (`AC-1`):**
   - In `src/app/(app)/_layout.tsx`, declare `export const unstable_settings = { initialRouteName: 'home' };` and import `{ Tabs }` from `'expo-router/js-tabs'` (never pass an `initialRouteName` JSX prop to `<Tabs>`).
   - Wrap `<Tabs>` in `<View style={{ flex: 1, backgroundColor: colors.background }}>` and configure `screenOptions` with `headerShown: false`, `sceneStyle: { backgroundColor: colors.background }`, `tabBarActiveTintColor: colors.accentText`, `tabBarInactiveTintColor: colors.textMuted`, and responsive `tabBarStyle` (`colors.surface` background, `colors.borderSubtle` border, plus `maxWidth: 520, width: '100%', alignSelf: 'center', marginBottom: 12, borderRadius: 14, borderWidth: 1` when `Platform.OS === 'web' && width >= 640`).
   - Register `<Tabs.Screen name="home" />` (`title: 'Home'`, `tabBarButtonTestID: 'tab-home'`, `SymbolView` `{ ios: 'house.fill', android: 'home', web: 'home' }` with `tintColor={color}`) and `<Tabs.Screen name="profile" />` (`title: 'Profile'`, `tabBarButtonTestID: 'tab-profile'`, `SymbolView` `{ ios: 'person.crop.circle.fill', android: 'person', web: 'person' }` with `tintColor={color}`).
   - In `src/app/_layout.tsx`, update `RootNavigationGuard` so `status === 'Completed'` && `!inAppGroup` executes `router.replace('/(app)/home')`.
3. **Enhance `apps/mobile/src/app/(app)/profile.tsx` (`AC-4`, `AC-5`):**
   - Migrate all hardcoded styles in `profile.tsx` to `useTheme()` semantic tokens (using `textSecondary` for captions on `surfaceMuted`).
   - Add **Avatar Studio**: `<UserAvatar size={80} testID="profile-avatar-preview" />`, `"Regenerate"` button (`testID="profile-avatar-regenerate"`, generating a new opaque seed via `generateClientAvatarSeed()` while keeping the selected style), and 6-style radio group (`testID="profile-avatar-style-<slug>"`, `accessibilityRole="radio"`, `accessibilityState={{ selected }}`).
   - Add **Appearance Personalization**: `theme_mode` 3-option radio group (`testID="profile-theme-mode-<mode>"`) and `accent_color` 6-swatch radio group (`testID="profile-accent-<color>"`), calling `previewAppearance(...)` immediately on selection so active UI colors update live across `Profile`, `Home`, and shared components.
   - Extend `handleSave` to include `avatar_url`, `theme_mode`, and `accent_color` on `ProfileUpsertRequest` whenever changed from `savedProfile` (never sending explicit `null`), preserving `ErrorBanner` retry behavior and local `Sign out`.
4. **Add & expand RNTL component/navigation tests:**
   - Create `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx` testing `RootLayout` / `RootNavigationGuard` routing `Completed` users to `'/(app)/home'` while blocking `Unauthenticated` (`'/(auth)/login'`) and `NeedsProfile` (`'/(onboarding)/profile-setup'`), `(app)/_layout.tsx` tab configuration, and `HomeScreen` greeting, avatar, summary card values, `"Customize profile & appearance"` navigation to `'/(app)/profile'`, and `"Workspace ready"` section.
   - Expand `apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx` to cover DiceBear style switching, seed regeneration, live `theme_mode` and `accent_color` preview updates, `PUT /v1/me/profile` request body verification for modified avatar/theme fields, and `422`/`503` error handling.

## Verification and Test Plan

- **Commands to run (from repository root — run `lint:mobile` BEFORE `typecheck:mobile` so Expo regenerates `.expo/types/router.d.ts` for `'/(app)/home'`):**
  - `pnpm run lint:mobile`
  - `pnpm run typecheck:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:**
  - `.expo/types/router.d.ts` includes `/(app)/home`, `expo lint` exits `0`, and `tsc --noEmit` exits `0`.
  - All `jest-expo` + RNTL test suites (`AuthProvider`, `auth-screens`, `deep-links`, `ThemeProvider`, `avatar`, `home-shell`, `profile-flow`) pass.
  - Covers `US-0002` `AC-1`, `AC-2`, `AC-4`, `AC-5`, and `AC-6`.

## Security and Data Impact

- **Data / Auth / Storage:** `ProfileScreen` constructs only canonical whitelisted `https://api.dicebear.com/9.x/<style>/png?seed=<seed>&size=128` URLs with PII-free opaque seeds and omits unchanged optional fields (never sending `null`); `RootNavigationGuard` continues blocking unauthenticated and unonboarded access to `/(app)/*`.
- **Dependencies introduced:** `none` (uses already-installed `expo-router`, `expo-symbols`, `expo-image`).

## Risks and Rollback

- **Known risks:** Running `tsc --noEmit` before `expo lint` (or `npx expo customize tsconfig.json`) after creating `src/app/(app)/home.tsx` would use stale `.expo/types/router.d.ts` and reject `'/(app)/home'`; always run `pnpm run lint:mobile` first.
- **Rollback strategy:** `git checkout -- apps/mobile/src/app/_layout.tsx apps/mobile/src/app/(app)/_layout.tsx apps/mobile/src/app/(app)/profile.tsx apps/mobile/src/features/profile/__tests__/profile-flow.test.tsx` and delete `apps/mobile/src/app/(app)/home.tsx` and `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx`.

## Operational Checklist (DoR / DoD)

- `[x]` Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- `[x]` Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion (pending final Human Gate: commit / push / PR).
- `[x]` Independent review completed: `APPROVED` (2026-12-13, isolated Standard-tier `flash` reviewer; 0 blocking findings; `lint:mobile`, `typecheck:mobile`, and 7 suites / 55 RNTL tests verified green).
- `[x]` Explicit human approval obtained where required by [AGENTS.md](../../../../../AGENTS.md) (`2026-12-13`).
