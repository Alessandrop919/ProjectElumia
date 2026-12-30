# TASK-0027: Mobile 3-Tab Precision Dock, Workouts History Feed (`index.tsx`), Exercise Catalog (`exercises.tsx`), `Home` Weekly Summary (`home.tsx`) & Tests

- **ID:** `TASK-0027`
- **Tracking Issue:** `#40`
- **Parent User Story:** `US-0004` (`#34`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0026`

## Technical Objective

Complete the `US-0004` mobile experience per Sections 4.2–4.3 of [us-0004-workouts-core.md](../../../../designs/features/us-0004-workouts-core.md): expand the `(app)` Style A Precision Dock to 3 active tabs (`Home`, `Workouts`, `Profile`), build the Workouts History feed (`index.tsx`) and Exercise Catalog & Custom Exercises manager (`exercises.tsx`), and replace the `Home` "Workspace ready" and temporary `US-0003` UI specimen cards with the live `SEC.01 // WEEKLY TELEMETRY` Weekly Workout Summary card (`US-0004` AC-6, AC-7).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/src/app/(app)/_layout.tsx`, `apps/mobile/src/app/(app)/home.tsx`, `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx`, `apps/mobile/src/features/workouts/units.ts`, `docs/designs/features/us-0004-workouts-core.md` (Sections 4.2–4.3), `docs/designs/DESIGN_SYSTEM.md`
- **Files to create / modify:**
  - Modify `apps/mobile/src/app/(app)/_layout.tsx` (add `workouts` tab -> 3 active tabs; verify Expo SDK `expo-symbols` icon names)
  - Create `apps/mobile/src/app/(app)/workouts/index.tsx`
  - Create `apps/mobile/src/app/(app)/workouts/exercises.tsx`
  - Modify `apps/mobile/src/app/(app)/home.tsx`
  - Create `apps/mobile/src/features/workouts/__tests__/workouts-catalog-history.test.tsx`
  - Modify `apps/mobile/src/features/profile/__tests__/home-shell.test.tsx`
- **Files NOT to touch:** `apps/mobile/src/app/(app)/workouts/new.tsx`, `apps/mobile/src/app/(app)/workouts/[id].tsx`, `apps/mobile/src/features/workouts/units.ts`, `apps/api/**`, `packages/api-client/**`, `supabase/**`

## Execution Plan

1. Update `apps/mobile/src/app/(app)/_layout.tsx` to add the `workouts` tab (`title: "Workouts"`, `tabBarButtonTestID: "tab-workouts"`, verified `expo-symbols` icon) between `home` and `profile` (no placeholder `Habits` tab), and hide the Precision Dock while on nested `workouts/new` and `workouts/[id]` screens so their sticky action footers sit cleanly at the bottom.
2. Create `apps/mobile/src/app/(app)/workouts/index.tsx` (Precision Log Feed: compact header with primary `+ Log Workout` CTA and secondary `Catalog` button, `SegmentedControl` filter `All | Strength | Cardio | Hybrid` wired server-side to `GET /v1/workouts?session_type=...&limit=20&offset=0` with `has_more`-driven `Load more` pagination; each session `ObservatoryCard` displays title + date/duration + `[pr: ★ N]` tag, normalized intra-session `ConstellationChart` (`Set 1 → Set N`, color-coded per exercise), a complete uncapped compact table of all exercises in the session with left single-frame movement artwork + chart color bar, exercise name, set/rep or duration summary, and top weight/time (`★` if PR), and an inline `Duplicate` action with in-flight anti-double-submit lock calling `duplicateWorkout` -> `/(app)/workouts/[new_id]?mode=edit`; loading state, retryable `ErrorBanner`, and distinct empty states for *no workouts yet* (`+ Log Workout`) vs. *no matches for active filter* (`Reset filter`); refetched on focus).
3. Create `apps/mobile/src/app/(app)/workouts/exercises.tsx` (search bar + `+ Custom` button, `MY CUSTOM` section pinned at the top followed by muscle-group sections of the 45 standard read-only exercises with movement thumbnails consistent with `ExercisePickerModal`, and a dedicated Modal form for creating/editing custom exercises; uses `ExerciseResponse.is_in_use` to disable `modality` changes and `Delete` on in-use custom exercises with a clear inline explanation while still surfacing authoritative backend `409` conflicts via `ErrorBanner`, plus loading, retryable error states, and in-flight mutation locks).
4. Update `apps/mobile/src/app/(app)/home.tsx`: remove `home-workspace-ready-card` and temporary `US-0003` UI specimen cards (`SEC.03`–`SEC.05`); place `home-weekly-summary-card` (`SEC.01 // WEEKLY TELEMETRY`, fetched via `getWorkoutSummary` on focus) above `SEC.02 // ACCOUNT & THEME`; demote Account & Theme CTA to `secondary` so `+ Log Workout` (`testID="home-log-workout-button"`) is the sole `brandAmber` primary CTA; render 3-column tabular KPI grid, `[streak: Nw]`, `[pr: ★ N]` when `> 0`, clickable `LAST · <title> →` shortcut navigating directly to `/(app)/workouts/[last_session.id]` when present, zero-shift 0-session empty state, loading state, and retryable `ErrorBanner`.
5. Add `workouts-catalog-history.test.tsx` (server-side `session_type` filtering + `Load more` pagination, distinct empty history vs. empty filter states, inline duplicate in-flight lock & navigation, custom exercise CRUD with `is_in_use` disabled `modality`/`Delete` protections & `409` conflict banner) and update `home-shell.test.tsx` (Weekly Summary metric & imperial rendering, empty/error/retry states, `+ Log Workout` navigation, 3-tab Precision Dock).

## Verification and Test Plan

- **Commands to run (from repo root):**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:** Zero TypeScript/ESLint errors; all `home-shell.test.tsx`, `workouts-catalog-history.test.tsx`, and existing mobile test suites pass (`US-0004` AC-6, AC-7).

## Security and Data Impact

- **Data / Auth / Storage:** Reads/writes exclusively via `@elumia/api-client`; zero ad-hoc colors or new dependencies.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Verifying exact `expo-symbols` icon names against the installed Expo SDK version (per `apps/mobile/AGENTS.md`) and ensuring `useFocusEffect` avoids infinite re-fetch loops.
- **Rollback strategy:** `git checkout -- apps/mobile/src/app/(app)/_layout.tsx apps/mobile/src/app/(app)/home.tsx apps/mobile/src/features/profile/__tests__/home-shell.test.tsx` and delete new `index.tsx`, `exercises.tsx`, and test files prior to commit.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `APPROVED` (2026-12-16) after fixing the single Must fix (returning to History from a session stacked a second History screen; `[id].tsx` now uses `router.dismissTo`, an approved exception to this File Scope). Should fix and Nit findings remain open and are listed in PR #43.
- **Closeout (2026-12-16):** verified against the Definition of Done on `a2b50cd` (PR #43 merged). `tsc --noEmit` and `expo lint` clean, `jest` 128 passed. The Should fix and Nit findings listed above were closed by PR #44. Not tried: native app. Known limit (Nit, from code reading): reaching Home during a session edit and reopening that session from "last session" can let a later "History" discard the edit.
