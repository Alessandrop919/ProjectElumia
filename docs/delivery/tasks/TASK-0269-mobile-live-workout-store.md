# TASK-0269: Mobile: live workout store and deletion on Sign out

- **ID:** `TASK-0269`
- **Tracking Issue:** `#397`
- **Parent User Story:** `US-0007` (`#250`)
- **Status:** `In Review`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0268`
- **Size estimate:** `2 files / ~190 lines`
- **Planned PR:** 1/2, into `feat/frontend-overhaul`

## Technical Objective

Add a store with one workout for one user: read at start, write on every change, `useLiveWorkout`, deletion on `Sign out` (AC-7, AC-11).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`; `apps/mobile/src/features/workouts/live-workout.ts`; `apps/mobile/src/features/auth/AuthProvider.tsx`; the health import file storage under `apps/mobile/src/features/health/`
- **Files to create / modify:** `apps/mobile/src/features/workouts/live-workout-store.ts`, `apps/mobile/src/features/auth/AuthProvider.tsx`; tests `__tests__/live-workout-store.test.ts`, `AuthProvider.test.tsx`; test setup `apps/mobile/jest.setup.ts`
- **Files NOT to touch:** `apps/api/`, `supabase/`, the `401` session handling

## Execution Plan

1. Write the storage for web and native.
2. Add the store and `useLiveWorkout`.
3. Delete the workout in `signOutLocal`.
4. Add the mock and the tests.

## Constraints

- Web uses `localStorage`; native uses `File` with `textSync` and `writeSync` in the cache folder (Approved Decision 1), already installed. `SecureStore` is not used because of its 2048 byte limit.
- A failed write never stops the workout: it stays in memory. No value is ever logged.
- `signOutLocal` deletes the workout, including the sign-outs of the password reset screen. The `401` path does not (Approved Decision 5).
- `start` reads the storage again first, so a second web tab does not replace a workout. `shortcut:` two tabs changing the same workout keep the last write; add a `storage` listener if this is reported.
- One `expo-file-system` mock in `jest.setup.ts` covers the tests that render `AuthProvider`.

## Verification and Test Plan

- **Commands to run:** the lint, typecheck, and test commands of `apps/mobile/AGENTS.md`
- **Expected verification outcomes:** Tests cover restore, another user, a failed write, `Sign out`, and that `401` keeps the workout.

## Security and Data Impact

- **Data / Auth / Storage:** Training values stored only on the device, for one user, never logged. Changes `AuthProvider.tsx` as approved: `Sign out` deletes the workout, `401` does not. No server-side change.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** No visible effect until PR 2 wires it in.
- **Rollback strategy:** Revert the task commit.

## Review

- [x] Independent review verdict: `PASS` (round 2; round 1 Must fix on native cache clearing and two Nice to have resolved. AC-11 amended by the user on 2026-12-27: the password reset screen sign-outs also delete the workout).
