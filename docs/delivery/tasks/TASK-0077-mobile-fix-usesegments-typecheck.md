# TASK-0077: Mobile: Fix TS2493 in `useSegments()` Typecheck Without Generated Typed Routes

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0077`
- **Tracking Issue:** `#115`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Ready` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none` (verification uses CI job `mobile` on PR #112)
- **Size estimate:** `2 files / ~4 lines`

## Technical Objective

CI job `mobile` fails at `npx tsc --noEmit` with `TS2493: Tuple type '[string]' of length '1' has no element at index '1'` at `src/app/_layout.tsx(80,34)` and `src/app/(app)/profile/index.tsx(205,42)`. Root cause (reproduced in a clean clone): `apps/mobile/tsconfig.json` includes `.expo/types/**/*.ts` and `expo-env.d.ts`, which Expo generates (`typedRoutes: true` in `app.json`) and which are gitignored; without them `useSegments()` is typed `[string]`, so `segments[1]` does not compile. Annotate the result as `string[]` (`const segments: string[] = useSegments();`), which compiles both with and without the generated types. Do not change CI or `tsconfig.json`.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/tsconfig.json`, `apps/mobile/src/app/_layout.tsx` (lines 70-90), `apps/mobile/src/app/(app)/profile/index.tsx` (lines 140-210)
- **Files to create / modify:** Modify `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/app/(app)/profile/index.tsx`
- **Files NOT to touch:** `.github/workflows/**` (`TASK-0075`), `apps/mobile/tsconfig.json`, `apps/mobile/app.json`, any `package.json`, `apps/mobile/src/app/(app)/_layout.tsx`

## Execution Plan

1. Annotate `segments` as `string[]` at both call sites; no other change.
2. In a scratch clone without `.expo/`, build `@elumia/api-client` and run `npx tsc --noEmit`.
3. Run the area checks in `apps/mobile`.

## Verification and Test Plan

- **Commands to run:** in `apps/mobile`: `npx tsc --noEmit`, `npx expo lint`, `npx jest`; in a scratch clone outside the repo (no `.expo/`, after `pnpm --filter @elumia/api-client run build`): `npx tsc --noEmit`; on the PR: `gh pr checks <n>`.
- **Expected verification outcomes:** both typechecks exit `0`; lint and jest unchanged; CI job `mobile` passes. No new test: type-only annotation with no logic change.

## Security and Data Impact

- **Data / Auth / Storage:** none. The auth/route-guard logic reading `segments` is unchanged.
- **Dependencies introduced:** none.

## Risks and Rollback

- **Known risks:** with generated typed routes the union of tuples is assignable to `string[]`; confirmed by the local typecheck with `.expo/types` present.
- **Rollback strategy:** revert the two annotations.

## Review

- [ ] Independent review verdict: `[PASS | BLOCKED — summary of resolved findings]`.
