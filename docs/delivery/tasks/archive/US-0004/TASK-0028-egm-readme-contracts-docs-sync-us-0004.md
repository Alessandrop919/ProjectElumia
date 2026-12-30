# TASK-0028: Sync EGM `README.md` Contracts & `docs/INDEX.md` for `US-0004`

- **ID:** `TASK-0028`
- **Tracking Issue:** `#41`
- **Parent User Story:** `US-0004` (`#34`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `TASK-0027`

## Technical Objective

Synchronize all impacted EGM `README.md` contracts (`supabase`, `apps/api`, `apps/api/src/api`, `packages/api-client`, `apps/mobile`, root `README.md`) and `docs/INDEX.md` so every documented interface, invariant, side effect, and verification command truthfully reflects the delivered `US-0004` Workouts Core vertical slice (`US-0004` AC-7).

## File Scope

- **Files to read before starting:** `README.md`, `supabase/README.md`, `apps/api/README.md`, `apps/api/src/api/README.md`, `packages/api-client/README.md`, `apps/mobile/README.md`, `docs/INDEX.md`, `docs/requirements/user-stories/US-0004-workouts-core.md`
- **Files to create / modify:**
  - Modify `supabase/README.md`
  - Modify `apps/api/README.md` and `apps/api/src/api/README.md`
  - Modify `packages/api-client/README.md`
  - Modify `apps/mobile/README.md`
  - Modify `README.md`
  - Modify `docs/INDEX.md` (status updates)
- **Files NOT to touch:** `docs/product/PRODUCT_BRIEF.md`, `docs/designs/**`, `docs/architecture/adr/**`, source code in `apps/**`, `packages/**`, `supabase/migrations/**`

## Execution Plan

1. Update `supabase/README.md` to document `app.exercises`, `app.workout_sessions`, `app.workout_sets`, `FORCE RLS` global-read/user-write policies, and the 45-exercise standard catalog seed.
2. Update `apps/api/README.md`, `apps/api/src/api/README.md`, and `packages/api-client/README.md` to document `/v1/exercises`, `/v1/workouts`, `/v1/workouts/{session_id}/duplicate`, `/v1/workouts/summary`, CORS `POST`/`DELETE`, derived `[pr: ★]`, and the regenerated `@elumia/api-client` operations.
3. Update `apps/mobile/README.md` and root `README.md` to document the 3-tab Precision Dock (`Home · Workouts · Profile`), the `Workouts` stack (`index`, `new`, `[id]`, `exercises`), `units.ts`, and the `Home` Weekly Workout Summary card.
4. Update `docs/INDEX.md` statuses as appropriate and verify all Markdown links resolve cleanly.

## Verification and Test Plan

- **Commands to run:** `git status -sb` and link/consistency inspection across all modified `README.md` contracts and `docs/INDEX.md`.
- **Expected verification outcomes:** Every modified `README.md` contract accurately matches verified repository code with zero broken relative links (`US-0004` AC-7).

## Security and Data Impact

- **Data / Auth / Storage:** `none` (documentation only).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** Updating contracts before `TASK-0027` completes could introduce doc/code drift.
- **Rollback strategy:** `git checkout -- README.md supabase/README.md apps/api/README.md apps/api/src/api/README.md packages/api-client/README.md apps/mobile/README.md docs/INDEX.md` prior to commit.

## Operational Checklist (DoR / DoD)

- [x] Satisfies [DEFINITION_OF_READY.md](../../../DEFINITION_OF_READY.md) prior to start.
- [x] Satisfies [DEFINITION_OF_DONE.md](../../../DEFINITION_OF_DONE.md) upon completion.
- [x] Independent review verdict: `PASS` (`Standard` isolated review; zero Must fix; the unsaved-input and PostgREST wording findings were fixed; the stale `TASK-0027` status is outside this task's File Scope).
- **Closeout (2026-12-16):** verified against the Definition of Done on `a2b50cd` (PR #43 merged). Relative links in the synced `README.md` contracts and `docs/INDEX.md` resolve.
