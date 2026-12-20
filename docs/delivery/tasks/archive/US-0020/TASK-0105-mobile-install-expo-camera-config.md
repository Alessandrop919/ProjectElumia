# TASK-0105: Mobile: Install expo-camera & Configure Camera-Only Plugin (app.json)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0105`
- **Tracking Issue:** `#159`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `3 files / ~30 lines`

## Technical Objective

Install the pre-approved `expo-camera` dependency in `apps/mobile/` using `npx expo install expo-camera` and configure the least-privilege `expo-camera` config plugin in `apps/mobile/app.json` with `recordAudioAndroid: false` so Android never requests `RECORD_AUDIO` and iOS includes only `NSCameraUsageDescription` (`AC-7`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 4.1 (lines 596–610)
  - [apps/mobile/package.json](../../../../../apps/mobile/package.json) and [apps/mobile/app.json](../../../../../apps/mobile/app.json)
- **Files to create / modify:**
  - Modify `apps/mobile/package.json` (via `npx expo install expo-camera`)
  - Modify `pnpm-lock.yaml` (via `npx expo install expo-camera`)
  - Modify `apps/mobile/app.json`
- **Files NOT to touch:** `apps/mobile/src/**`, `ios/**`, `android/**` (CNG-generated), `apps/api/**`, `supabase/**`.

## Execution Plan

1. From `apps/mobile/`, run `npx expo install expo-camera` (never `npm`/`yarn`/`pnpm add` and never create `package-lock.json` or `yarn.lock`).
2. Add the `expo-camera` plugin entry to `apps/mobile/app.json` `expo.plugins` with `cameraPermission` and `"recordAudioAndroid": false` per Section 4.1.
3. Run mobile typecheck, lint, Jest, and `node scripts/verify-governance.mjs` to confirm zero regressions and lockfile hygiene.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
  - `node scripts/verify-governance.mjs`
- **Expected verification outcomes:** `expo-camera` is installed cleanly with SDK-compatible version in `apps/mobile/package.json` and `pnpm-lock.yaml`; `app.json` sets `"recordAudioAndroid": false`; typecheck, lint, Jest, and governance checks pass.

## Security and Data Impact

- **Data / Auth / Storage:** Camera-only native permission (`recordAudioAndroid: false`; zero microphone permission requested).
- **Dependencies introduced:** `expo-camera` — native `EAN`/`UPC` barcode scanning on iOS and Android development builds (explicitly pre-approved by Alessandro Petrini on `2026-12-19` and `2026-12-20`).

## Risks and Rollback

- **Known risks:** Running `npx expo install` with wrong package manager flags could generate `package-lock.json`; verify `git status` and `verify-governance.mjs`.
- **Rollback strategy:** Revert `apps/mobile/package.json`, `pnpm-lock.yaml`, and `apps/mobile/app.json`, then run `pnpm install`.

## Review

- [x] Independent review verdict: `PASS` (0 Must fix; `microphonePermission: false` added beyond design §4.1 snippet to honor its iOS camera-only intent; jest flaky once under parallel load).
