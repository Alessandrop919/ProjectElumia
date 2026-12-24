# mobile (`apps/mobile`)

## Overview

Cross-platform iOS, Android, and Web SPA client for `ProjectElumia` (Expo, React Native, Expo Router, TypeScript; versions in `package.json`).
Implements auth, onboarding, 10 Space Themes, workout logging/templates/history/exercise insights, daily nutrition tracking (diary, custom foods, barcode scanning, Saved Meals), and Samsung Health archive import (read-only External Activities).
Governed by [ADR-0002](../../docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md), [ADR-0004](../../docs/architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md), [DESIGN_SYSTEM.md](../../docs/designs/DESIGN_SYSTEM.md), [AGENTS.md](./AGENTS.md), and [../../AGENTS.md](../../AGENTS.md).

## Interface

- **Manifest & config:** `package.json` (`@elumia/api-client`, `@supabase/supabase-js`, Expo SDK, `expo-camera`, `fflate`, `react-native-svg`; `start|android|ios|web|lint|test`), `app.json` (`scheme: "elumia"`, `web.output: "single"`, `expo-camera` camera-only plugin with `microphonePermission: false` and `recordAudioAndroid: false`, `typedRoutes`, `reactCompiler`), `.env.example`, `assets/fonts/` (6 `.ttf`), `eslint.config.js`, `jest.config.js`, `jest.setup.ts`, `tsconfig.json`.
- **Source layout (`src/`):**
  - `src/app/` — `_layout.tsx` (fonts, providers, `RootNavigationGuard`), `index.tsx`, `(auth)/`, `(onboarding)/profile-setup.tsx`.
  - `src/app/(app)/` — `_layout.tsx` (4-tab Precision Dock `Home · Workouts · Nutrition · Profile`, `dockCell` `paddingHorizontal: 4`, Web `maxWidth: 600`, hidden on nested `nutrition/*` routes), `home/` (`_layout.tsx`, `index.tsx`: `SEC.01 // DAILY NUTRITION`, `SEC.02 // WEEKLY TELEMETRY`, `SEC.03 // ACCOUNT & THEME`), `nutrition/` (`_layout.tsx`, `index.tsx`, `targets.tsx`, `lookup.tsx`, `scanner.tsx`, `custom-foods/{new,[id]}.tsx`, `saved-meals/{new,[id]}.tsx`), `profile/` (`index.tsx`, `integrations/`), `workouts/` (`index.tsx`, `new.tsx`, `[id].tsx`, `exercises.tsx`, `external/[id].tsx`, `insights/[exerciseId].tsx`, `templates/`).
  - `src/lib/` — `session-storage.ts`, `supabase.ts`, `api.ts` (`@elumia/api-client` + `401` sign-out).
  - `src/features/auth/` — `AuthProvider.tsx`, `deep-links.ts`, `device-defaults.ts`.
  - `src/features/theme/` — `ThemeProvider.tsx`, `tokens.ts`, `appearance-storage.ts`.
  - `src/features/profile/` — `avatar.ts` (DiceBear `9.x`, initials), `preferences.ts`, `regions.ts`.
  - `src/features/workouts/` — `WorkoutLogger.tsx`, `WorkoutEditor.tsx`, `TemplateEditor.tsx`, `TemplatesPanel.tsx`, `HistoryPanel.tsx`, `ExerciseInsightsView.tsx`, `ExerciseHistoryList.tsx`, `units.ts`, `open-history.ts`.
  - `src/features/nutrition/` — `DailyNutritionCard.tsx`, `DiaryPanel.tsx`, `EditDiaryEntryModal.tsx`, `CustomFoodsPanel.tsx`, `CustomFoodForm.tsx`, `SavedMealsPanel.tsx`, `SavedMealEditor.tsx`, `BarcodeScannerView.{native,web}.tsx`, `BarcodeScannerView.d.ts`, `formatting.ts`, `open-nutrition-diary.ts`.
  - `src/features/health/` — `useSamsungImport.ts`, `chunk-plan.ts`, `resume-store.ts`, `export-zip.ts`, `IntegrationsScreen.tsx`, `ConsentScreen.tsx`, `ExternalActivityDetail.tsx`.
  - `src/features/observatory/` — `AlignmentRing.tsx`.
  - `src/components/` — `Button.tsx`, `ElumiaLogo.tsx`, `ScreenContainer.tsx`, `ObservatoryCard.tsx`, `SelectField.tsx`, `UserAvatar.tsx` (10 primitives total).

## Invariants

- **CNG, TS & routing:** Strict TS + React Compiler; `ios/`/`android/` are CNG-generated & gitignored; only routes live in `src/app/` (`(app)/home/index.tsx` keeps `/` at `index.tsx`, [AGENTS.md](./AGENTS.md)).
- **Auth, cache & CSP (`ADR-0002`):** Publishable key only; `app.profiles` via `@elumia/api-client` -> `apps/api/` only. No `401` retry (`401` -> `signOut({ scope: 'local' })`); `AuthProvider` sends loading token to `GET /v1/me`; transient/`503` errors keep session/cache in `NetworkError`. `elumia.appearance.v2` stored apart from auth (`SecureStore` 2048-byte limit), hydrates frame 0, clears on `Unauthenticated`. Web CSP allows `img-src 'self' data: https://api.dicebear.com`.
- **Workouts, units & Back guard:** `@elumia/api-client` only; values round-trip in `kg`/`km` via `units.ts` (`unit_system`), preserving unedited stored values. In-app/Android Back confirm discards in logger/template-start/editor (Web Back & custom-exercise forms skip); same-user `SIGNED_IN` keeps screen mounted. `Home` `History` returns to History in `Workouts` or stacks above open logger/editor.
- **Exercise insights:** `workouts/insights/[exerciseId]` renders inside the `Workouts` stack with the Precision Dock visible (leaf `[exerciseId]` is not hidden in `src/app/(app)/_layout.tsx`); `openHistory` treats `'insights/[exerciseId]'` as dismissible (no draft); Back uses `router.back()` or replaces with `/(app)/workouts`. Entry points (`accessibilityRole="link"`) open `/(app)/workouts/insights/<id>` from read-mode exercise block headers in `workouts/[id].tsx` (non-link in edit mode), sibling exercise rows below the session `Pressable` in `HistoryPanel.tsx`, and main rows in `workouts/exercises.tsx` (keeping custom `Edit`/`Delete` presses). `ExerciseInsightsView` and `ExerciseHistoryList` refetch `getExerciseInsights` and `listExerciseHistory` (page size `20`) on focus via `useFocusEffect` without cross-visit caching, format pace via `units.ts` (`formatPace`), omit `Est. 1RM` when `null`, and link record events and history cards to `/(app)/workouts/<id>`.
- **Templates:** Rep/duration/distance targets only (no weights). `Start` sets rep targets as placeholders only, pre-fills `suggested_weight_kg`, warns `Weight not entered` on non-bodyweight/none strength sets with missing/`0` weight, records `template_id`. `Save as template` fixes performed reps, copies duration/distance, omits weight/RPE/notes/date, caps title at 80 chars; API checks `409` uniqueness.
- **Health import (Android/Web; iOS view-only):** Opens `ConsentScreen` if unconsented (native auto-continues; Web needs fresh `Import` click). ZIPs (>300 MiB/invalid/empty rejected without filenames/content) split deterministically via `buildChunkPlan` (`CHUNK_LIMITS_VERSION`: CSV then per-record files); `materializeChunk` inflates 1 chunk/request (<=5 MiB, 20k rows, 1k files) via `@elumia/api-client`. Resume key = ZIP size + entry count + export stamp (no filename); `recordCommitted` saves generation/chunks/counts (no health data) per ACK so `Retry`/resume skips committed chunks. `Cancel` keeps state; `409` stops without auto-restart & clears state (like `complete`/`reset`). ZIP/chunks/filenames never logged/persisted (memory-only for `Retry`/resume); native picker cache deleted after read/rejection.
- **External Activities:** Read-only (no edit/duplicate/save-as-template/delete); shown in `HistoryPanel` only under `All` with `Samsung Health` badge; `Delete imported data` keeps consent & Elumia workouts.
- **Nutrition & barcode scanning (`ADR-0004`):** All nutrition, food lookup, barcode, and Saved Meals requests go through `@elumia/api-client` -> `apps/api/` (zero direct Open Food Facts calls; `401` ignored on logout). Server `today_date` drives diary "today" and `Jump to Today`; localized comma decimals are parsed in `formatting.ts`. `lookup.tsx` queries Custom Foods and debounced/submitted OFF search independently so Custom Foods stay usable when OFF returns `503`. `BarcodeScannerView.native.tsx` isolates `expo-camera` (camera-only config: `microphonePermission: false`, `recordAudioAndroid: false`), gates `<CameraView>` on `useIsFocused()` with a single-scan ref lock, and renders an Observatory manual fallback; `BarcodeScannerView.web.tsx` has zero `expo-camera` import and renders manual `EAN`/`UPC` input directly (`Scan Barcode` omitted on Web). `SavedMealEditor` enforces `1..30` items, preserves inline snapshots on `PUT`, and guards unsaved changes.
- **Design System & build:** Zero ad-hoc hex colors ([DESIGN_SYSTEM.md](../../docs/designs/DESIGN_SYSTEM.md)); build `@elumia/api-client` `dist/` before checks ([../../README.md](../../README.md)).

## Side Effects

- Network: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_API_BASE_URL`, `https://api.dicebear.com/9.x/.../png` (`expo-image` `memory-disk` cache).
- Camera: native-only `expo-camera` barcode scanning (camera permission only, no audio/microphone permission, unmounted on blur via `useIsFocused()`; requires native dev build).
- Health ZIP: `expo-document-picker` read (deletes native temp cache), chunk upload to `EXPO_PUBLIC_API_BASE_URL`, resume state (`elumia.health-archive-resume` on Web `localStorage`, `health-archive-resume.json` in Android document dir).
- Session & UI: auth & `elumia.appearance.v2` in `expo-secure-store` / `localStorage`, native `AppState`, Web URL scrubbing (`window.history.replaceState`).

## Verification

Ensure prerequisites in [../../README.md](../../README.md) (`@elumia/api-client` `dist/`, `expo-env.d.ts`). From root: `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`.
