# mobile (`apps/mobile`)

## Overview

Cross-platform iOS, Android, and Web SPA client for `ProjectElumia` (Expo, React Native, Expo Router, TypeScript; versions in `package.json`).
Implements auth, onboarding, 10 Space Themes, workout logging/templates/history, and Samsung Health archive import (read-only External Activities).
Governed by [ADR-0002](../../docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md), [DESIGN_SYSTEM.md](../../docs/designs/DESIGN_SYSTEM.md), [AGENTS.md](./AGENTS.md), and [../../AGENTS.md](../../AGENTS.md).

## Interface

- **Manifest & config:** `package.json` (`@elumia/api-client`, `@supabase/supabase-js`, Expo SDK, `fflate`, `react-native-svg`; `start|android|ios|web|lint|test`), `app.json` (`scheme: "elumia"`, `web.output: "single"`, `typedRoutes`, `reactCompiler`), `.env.example`, `assets/fonts/` (6 `.ttf`), `eslint.config.js`, `jest.config.js`, `jest.setup.ts`, `tsconfig.json`.
- **Source layout (`src/`):**
  - `src/app/` — `_layout.tsx` (fonts, providers, `RootNavigationGuard`), `index.tsx`, `(auth)/`, `(onboarding)/profile-setup.tsx`.
  - `src/app/(app)/` — `_layout.tsx` (3-tab dock, Web `maxWidth: 520`), `home.tsx`, `profile/` (`index.tsx`, `integrations/`), `workouts/` (`index.tsx`, `new.tsx`, `[id].tsx`, `exercises.tsx`, `external/[id].tsx`, `templates/`).
  - `src/lib/` — `session-storage.ts`, `supabase.ts`, `api.ts` (`@elumia/api-client` + `401` sign-out).
  - `src/features/auth/` — `AuthProvider.tsx`, `deep-links.ts`, `device-defaults.ts`.
  - `src/features/theme/` — `ThemeProvider.tsx`, `tokens.ts`, `appearance-storage.ts`.
  - `src/features/profile/` — `avatar.ts` (DiceBear `9.x`, initials), `preferences.ts`, `regions.ts`.
  - `src/features/workouts/` — `WorkoutLogger.tsx`, `WorkoutEditor.tsx`, `TemplateEditor.tsx`, `TemplatesPanel.tsx`, `HistoryPanel.tsx`, `units.ts`, `open-history.ts`.
  - `src/features/health/` — `useSamsungImport.ts`, `chunk-plan.ts`, `resume-store.ts`, `export-zip.ts`, `IntegrationsScreen.tsx`, `ConsentScreen.tsx`, `ExternalActivityDetail.tsx`.
  - `src/components/` — `Button.tsx`, `ElumiaLogo.tsx`, `ScreenContainer.tsx`, `ObservatoryCard.tsx`, `SelectField.tsx`, `UserAvatar.tsx` (10 primitives total).

## Invariants

- **CNG, TS & routing:** Strict TS + React Compiler; `ios/`/`android/` are CNG-generated & gitignored; only routes live in `src/app/` (`(app)/home.tsx` keeps `/` at `index.tsx`, [AGENTS.md](./AGENTS.md)).
- **Auth, cache & CSP (`ADR-0002`):** Publishable key only; `app.profiles` via `@elumia/api-client` -> `apps/api/` only. No `401` retry (`401` -> `signOut({ scope: 'local' })`); `AuthProvider` sends loading token to `GET /v1/me`; transient/`503` errors keep session/cache in `NetworkError`. `elumia.appearance.v2` stored apart from auth (`SecureStore` 2048-byte limit), hydrates frame 0, clears on `Unauthenticated`. Web CSP allows `img-src 'self' data: https://api.dicebear.com`.
- **Workouts, units & Back guard:** `@elumia/api-client` only; values round-trip in `kg`/`km` via `units.ts` (`unit_system`), preserving unedited stored values. In-app/Android Back confirm discards in logger/template-start/editor (Web Back & custom-exercise forms skip); same-user `SIGNED_IN` keeps screen mounted. `Home` `History` returns to History in `Workouts` or stacks above open logger/editor.
- **Templates:** Rep/duration/distance targets only (no weights). `Start` sets rep targets as placeholders only, pre-fills `suggested_weight_kg`, warns `Weight not entered` on non-bodyweight/none strength sets with missing/`0` weight, records `template_id`. `Save as template` fixes performed reps, copies duration/distance, omits weight/RPE/notes/date, caps title at 80 chars; API checks `409` uniqueness.
- **Health import (Android/Web; iOS view-only):** Opens `ConsentScreen` if unconsented (native auto-continues; Web needs fresh `Import` click). ZIPs (>300 MiB/invalid/empty rejected without filenames/content) split deterministically via `buildChunkPlan` (`CHUNK_LIMITS_VERSION`: CSV then per-record files); `materializeChunk` inflates 1 chunk/request (<=5 MiB, 20k rows, 1k files) via `@elumia/api-client`. Resume key = ZIP size + entry count + export stamp (no filename); `recordCommitted` saves generation/chunks/counts (no health data) per ACK so `Retry`/resume skips committed chunks. `Cancel` keeps state; `409` stops without auto-restart & clears state (like `complete`/`reset`). ZIP/chunks/filenames never logged/persisted (memory-only for `Retry`/resume); native picker cache deleted after read/rejection.
- **External Activities:** Read-only (no edit/duplicate/save-as-template/delete); shown in `HistoryPanel` only under `All` with `Samsung Health` badge; `Delete imported data` keeps consent & Elumia workouts.
- **Design System & build:** Zero ad-hoc hex colors ([DESIGN_SYSTEM.md](../../docs/designs/DESIGN_SYSTEM.md)); build `@elumia/api-client` `dist/` before checks ([../../README.md](../../README.md)).

## Side Effects

- Network: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_API_BASE_URL`, `https://api.dicebear.com/9.x/.../png` (`expo-image` `memory-disk` cache).
- Health ZIP: `expo-document-picker` read (deletes native temp cache), chunk upload to `EXPO_PUBLIC_API_BASE_URL`, resume state (`elumia.health-archive-resume` on Web `localStorage`, `health-archive-resume.json` in Android document dir).
- Session & UI: auth & `elumia.appearance.v2` in `expo-secure-store` / `localStorage`, native `AppState`, Web URL scrubbing (`window.history.replaceState`).

## Verification

Ensure prerequisites in [../../README.md](../../README.md) (`@elumia/api-client` `dist/`, `expo-env.d.ts`). From root: `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`.
