# TASK-0026: Mobile Workouts Unit Conversion (`units.ts`), Grouped-Block Hybrid Logger (`new.tsx`), Session Detail/Edit (`[id].tsx`), `[pr: ★]` Badges & Flow Tests

- **ID:** `TASK-0026`
- **Tracking Issue:** `#39`
- **Parent User Story:** `US-0004` (`#34`)
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0025`

## Technical Objective

Implement the Workouts client core in `apps/mobile/` per Sections 4.1–4.2 of [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md) and [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md): lossless `kg↔lb` / `km↔mi` / `mm:ss` conversion utilities (`units.ts`), nested Workouts stack layout (`workouts/_layout.tsx`), shared Grouped Exercise Blocks editor (`WorkoutEditor.tsx`) and searchable Exercise Picker (`ExercisePickerModal.tsx`), hybrid session creation (`new.tsx`), session detail/edit (`[id].tsx`) with `?mode=edit` cloned-session `Discard`, `brandAmber` `[pr: ★]` badges, and post-save PR summary banner (`US-0004` AC-6).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/README.md`, `apps/mobile/src/lib/api.ts`, `apps/mobile/src/features/theme/ThemeProvider.tsx`, `apps/mobile/src/components/ObservatoryCard.tsx`, `apps/mobile/src/components/TelemetryTag.tsx`, `apps/mobile/src/components/FormField.tsx`, `apps/mobile/src/components/SegmentedControl.tsx`, `docs/designs/features/us-0004-workouts-core.md` (Sections 4.1–4.2), `docs/designs/DESIGN_SYSTEM.md`
- **Files to create / modify:**
  - Create `apps/mobile/src/features/workouts/units.ts`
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
2. Create `apps/mobile/src/features/workouts/ExercisePickerModal.tsx` (searchable picker with `All | Strength | Cardio | Custom` filter + inline custom exercise creation via `createExercise`) and `apps/mobile/src/features/workouts/WorkoutEditor.tsx` (Style B terminal underline title, date/time + optional session duration in integer minutes `0..1440`, collapsible `Notes`, grouped `ObservatoryCard` exercise blocks `BLK.01 // <Exercise>` with `↑`/`↓` reorder renumbering `entry_order` `0..N-1` and `Remove Exercise`, Style A boxed numeric inputs with unit cells, `+ Add Set` prefilling previous set values, disabled last-set removal so 0-set blocks cannot occur, 2-level validation with inline per-field/per-cell errors + top `ErrorBanner` preserving all unsaved form state on `422`/`409`/network errors, in-flight mutation locks, and per-cell dirty tracking via `originalWeightKg`/`originalDistanceKm` for zero round-trip drift in Edit mode).
3. Create `apps/mobile/src/app/(app)/workouts/_layout.tsx`, `new.tsx` (`POST /v1/workouts` -> navigate to `/[id]`), and `[id].tsx` (session detail with per-set `brandAmber` `[pr: ★]` `TelemetryTag` badges, post-save `[pr: ★ N]` summary banner, `?mode=edit` explicit cloned-session banner with `Discard` -> `DELETE /v1/workouts/{id}`, `Save` -> `PUT` with zero-drift dirty tracking, and Back-navigation guard offering *Keep as-is / Discard clone / Continue editing*, `Duplicate Session` -> `POST /duplicate` -> `/[new_id]?mode=edit`, `Delete Session` with confirmation, in-flight locks on all mutating CTAs, loading state, and retryable `ErrorBanner`).
4. Add unit tests in `units.test.ts` (`,` -> `.` decimal parsing, `MM:SS`/`H:MM:SS` duration parsing & formatting, session minutes conversion, `0 -> null` normalization, rounding precision, metric/imperial round-trips) and RNTL flow tests in `workouts-flow.test.tsx` (hybrid creation with inline validation & preserved form state on errors, disabled last-set removal, previous-set prefill, anti-double-submit lock, detail `[pr: ★]` badges, zero-drift imperial edit round-trip, `?mode=edit` Back-navigation guard & `Discard`, duplicate & delete flows).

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

- [x] Satisfies [DEFINITION_OF_READY.md](../DEFINITION_OF_READY.md) prior to start.
- [ ] Satisfies [DEFINITION_OF_DONE.md](../DEFINITION_OF_DONE.md) upon completion.
- [ ] Independent review verdict: `pending` (substantive mobile/UI review).
