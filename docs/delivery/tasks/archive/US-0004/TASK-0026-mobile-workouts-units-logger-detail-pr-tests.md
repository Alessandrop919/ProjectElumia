# TASK-0026: Mobile Workouts Unit Conversion (`units.ts`), Grouped-Block Hybrid Logger (`new.tsx`), Session Detail/Edit (`[id].tsx`), `[pr: ★]` Badges & Flow Tests

- **ID:** `TASK-0026`
- **Tracking Issue:** `#39`
- **Parent User Story:** `US-0004` (`#34`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0025`

## Technical Objective

Implement the Workouts client core in `apps/mobile/` per Sections 4.1–4.2 of [us-0004-workouts-core.md](../../../../designs/features/us-0004-workouts-core.md) and [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md): lossless `kg↔lb` / `km↔mi` / `mm:ss` conversion utilities (`units.ts`), nested Workouts stack layout (`workouts/_layout.tsx`), shared Grouped Exercise Blocks editor (`WorkoutEditor.tsx`) and searchable Exercise Picker (`ExercisePickerModal.tsx`), hybrid session creation (`new.tsx`), session detail/edit (`[id].tsx`) with `?mode=edit` cloned-session `Discard`, `brandAmber` `[pr: ★]` badges, and post-save PR summary banner (`US-0004` AC-6).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/README.md`, `apps/mobile/src/lib/api.ts`, `apps/mobile/src/features/theme/ThemeProvider.tsx`, `apps/mobile/src/components/ObservatoryCard.tsx`, `apps/mobile/src/components/TelemetryTag.tsx`, `apps/mobile/src/components/FormField.tsx`, `apps/mobile/src/components/SegmentedControl.tsx`, `docs/designs/features/us-0004-workouts-core.md` (Sections 4.1–4.2), `docs/designs/DESIGN_SYSTEM.md`
- **Files to create / modify:**
  - Create `apps/mobile/src/features/workouts/units.ts`
  - Create `apps/mobile/src/features/workouts/exercise-artwork.ts` and single-frame movement artwork in `apps/mobile/assets/exercises/` (one shared placeholder for the 45 standard slugs, per-exercise assets in `TASK-0029`, + Observatory SVG fallback for custom exercises)
  - Create `apps/mobile/src/features/workouts/ConstellationChart.tsx`
  - Create `apps/mobile/src/features/workouts/WorkoutEditor.tsx`
  - Create `apps/mobile/src/features/workouts/ExercisePickerModal.tsx`
  - Create `apps/mobile/src/app/(app)/workouts/_layout.tsx`
  - Create `apps/mobile/src/app/(app)/workouts/new.tsx`
  - Create `apps/mobile/src/app/(app)/workouts/[id].tsx`
  - Create `apps/mobile/src/features/workouts/__tests__/units.test.ts`
  - Create `apps/mobile/src/features/workouts/__tests__/workouts-flow.test.tsx`
- **Files NOT to touch:** `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/app/(app)/home.tsx`, `apps/mobile/src/app/(app)/workouts/index.tsx`, `apps/mobile/src/app/(app)/workouts/exercises.tsx`, `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx`, `apps/api/**`, `packages/api-client/**`, `supabase/**`

## Execution Plan

1. Create `apps/mobile/src/features/workouts/units.ts` implementing `parseDecimalInput` (normalizing `,` -> `.`), `parseDurationInput` (`MM:SS` including `MM > 59` and `H:MM:SS`, `SS` in `00..59`, total `1..86400`), `minutesInputToSeconds` / `secondsToMinutesInput` (integer session minutes `0..1440`), `formatWeight`, `formatVolume`, `formatDistance`, `formatDuration`, `weightInputToKg` (`0 -> null`), `kgToWeightInput`, `distanceInputToKm` (`0 -> null`), and `kmToDistanceInput` using `ProfileResponse['unit_system']` from `@elumia/api-client` (zero manual DTOs).
2. Create `apps/mobile/src/features/workouts/exercise-artwork.ts` (mapping all 45 standard `slug`s to the shared placeholder in `apps/mobile/assets/exercises/` + Observatory SVG fallback for custom exercises) and `apps/mobile/src/features/workouts/ConstellationChart.tsx` (`react-native-svg` intra-session `Set 1 → Set N` normalized `0..100%` chart with color-coded exercise trajectories and dashed `brandAmber` `PR★` nodes).
3. Create `apps/mobile/src/features/workouts/ExercisePickerModal.tsx` (grouped by muscle-group sections `CHEST`, `BACK`, `LEGS`, ..., `CARDIO`, `CUSTOM` with no extra horizontal chips, text search, movement thumbnails, and inline custom exercise creation via `createExercise`) and `apps/mobile/src/features/workouts/WorkoutEditor.tsx` (minimal header with Style B terminal underline title + single collapsible metadata accordion for date/time, integer `MIN` `0..1440`, and Notes; grouped `ObservatoryCard` exercise blocks `BLK.01 // <Exercise>` with movement thumbnail, `↑`/`↓` reorder, `Remove Exercise`, and per-block `[+RPE]` toggle default off / auto-enabled when editing sessions with RPE; Style A boxed numeric inputs with unit cells; `+ Add Set` prefilling previous set values; disabled last-set removal; 2-level validation preserving unsaved form state on `422`/`409`/network errors; sticky bottom footer `[ + Exercise ]` + `[ Save ]`; in-flight mutation locks; and per-cell dirty tracking via `originalWeightKg`/`originalDistanceKm` for zero round-trip drift in Edit mode).
4. Create `apps/mobile/src/app/(app)/workouts/_layout.tsx`, `new.tsx` (`POST /v1/workouts` -> navigate to `/[id]`), and `[id].tsx` (top bar with `← History` and `Delete` with confirmation; extended intra-session `ConstellationChart`; grouped exercise blocks with movement thumbnails and per-set `brandAmber` `[pr: ★]` `TelemetryTag` badges; post-save `[pr: ★ N]` summary banner; sticky bottom action bar `[ Edit ]` + `[ Duplicate ]` in read mode; `?mode=edit` explicit cloned-session banner with `Discard` -> `DELETE /v1/workouts/{id}`, sticky footer `[ + Exercise ]` + `[ Save ]` -> `PUT` with zero-drift dirty tracking, and Back-navigation guard offering *Keep as-is / Discard clone / Continue editing*; in-flight locks on all mutating CTAs, loading state, and retryable `ErrorBanner`).
5. Add unit tests in `units.test.ts` (`,` -> `.` decimal parsing, `MM:SS`/`H:MM:SS` duration parsing & formatting, session minutes conversion, `0 -> null` normalization, rounding precision, metric/imperial round-trips) and RNTL flow tests in `workouts-flow.test.tsx` (hybrid creation with accordion metadata, per-block `[+RPE]` toggle, inline validation & preserved form state on errors, disabled last-set removal, previous-set prefill, anti-double-submit lock, muscle-sectioned picker, detail `ConstellationChart` + `[pr: ★]` badges, sticky Edit/Duplicate bar, zero-drift imperial edit round-trip, `?mode=edit` Back-navigation guard & `Discard`, duplicate & delete flows).

## Verification and Test Plan

- **Commands to run (from repo root):**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:** Zero TypeScript/ESLint errors; all new `units.test.ts` and `workouts-flow.test.tsx` suites plus existing mobile tests pass (`US-0004` AC-6).

## Security and Data Impact

- **Data / Auth / Storage:** Consumes `@elumia/api-client` with authenticated Bearer session; validates numeric inputs locally before sending canonical `kg`/`km` values to FastAPI. No ad-hoc hex colors or new dependencies.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Imperial↔metric input rounding drift when editing an existing session; `WorkoutEditor.tsx` must retain `originalWeightKg`/`originalDistanceKm` per row and reconvert only modified cells, verified with a zero-drift imperial edit round-trip test.
- **Rollback strategy:** Delete newly created files under `apps/mobile/src/features/workouts/` and `apps/mobile/src/app/(app)/workouts/` prior to commit.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `APPROVED` (2026-12-16) for the fixes of the three Must fix findings from the re-review of `23d458c`: (M1) `+ Add Set` keeps the canonical weight/distance; (M2) `?mode=edit` is dropped after saving a duplicate; (M3) a repeated `SIGNED_IN` for the same user no longer unmounts the screen (reproduced on web, then verified fixed). Its stale-ref finding is also fixed. The approved Should fix items are also implemented and reviewed (`APPROVED`): `workout_sets` exercise ownership RLS, function-scoped DB dependency, weekly streak test, onboarding kept mounted, Back fallback, discard and remove confirmations. Deferred: RPE toggle (unchanged), browser Back on web, api-client README (`TASK-0028`). Migrations replayed with `supabase db reset` (158 API tests passed) and the US-0004 design RLS description amended with user approval.
- **Closeout (2026-12-16):** verified against the Definition of Done on `a2b50cd` (PR #43 merged). `tsc --noEmit` and `expo lint` clean, `jest` 128 passed. Not tried: native app and Android hardware Back (the handler is covered by a mocked test only). Known limit: browser Back on web is not guarded.
