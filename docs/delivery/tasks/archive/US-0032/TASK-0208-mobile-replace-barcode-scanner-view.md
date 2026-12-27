# TASK-0208: Mobile: Replace BarcodeScannerView (native and web)

- **ID:** `TASK-0208`
- **Tracking Issue:** `#319`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0203`
- **Size estimate:** `3 files / ~280 lines`
- **Planned PR:** 2/5, into `feat/frontend-overhaul`

## Technical Objective

Build First Light `ScannerView` (`ScannerView.d.ts`, `ScannerView.native.tsx`, `ScannerView.web.tsx`) apart from legacy `BarcodeScannerView.*` so `scanner.tsx` never mixes Observatory and First Light before `TASK-0209`, preserving camera-only permission handling, `useIsFocused` camera release, `onMountError` fallback, and manual `EAN`/`UPC` validation.

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-6, AC-11, `apps/mobile/src/features/nutrition/BarcodeScannerView.native.tsx`, `apps/mobile/src/features/nutrition/BarcodeScannerView.web.tsx`, `apps/mobile/src/features/nutrition/BarcodeScannerView.d.ts`
- **Files to create / modify:** `apps/mobile/src/features/nutrition/ScannerView.d.ts`, `apps/mobile/src/features/nutrition/ScannerView.native.tsx`, `apps/mobile/src/features/nutrition/ScannerView.web.tsx`, `apps/mobile/src/features/nutrition/__tests__/ScannerView.test.tsx`
- **Files NOT to touch:** `apps/mobile/src/features/nutrition/BarcodeScannerView.*`, `apps/mobile/src/app/(app)/nutrition/scanner.tsx`, `apps/mobile/src/components/**`

## Execution Plan

1. Create `ScannerView.d.ts` and `ScannerView.native.tsx` with First Light tokens, `Button`, `TextField`, and `Skeleton`; keep `CameraView` (`ean13`, `ean8`, `upc_a`, `upc_e`, `facing="back"`), `scanLockRef`, blur release, and `onMountError` fallback.
2. Create `ScannerView.web.tsx` with First Light tokens, `Button`, and `TextField` without importing `expo-camera`.
3. Keep `scanner-camera-view`, `scanner-camera-unmounted`, `scanner-enable-camera-button`, `scanner-manual-*`, `scanner-search-by-name-button`, `scanner-create-custom-food-button`, and `scanner-web-notice` `testID`s; add unit tests in `ScannerView.test.tsx` while leaving existing `barcode-scanner.test.tsx` green.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** Native and web scanner views compile and pass existing scanner tests (updated alongside `TASK-0209`).

## Security and Data Impact

- **Data / Auth / Storage:** none (camera-only permission unchanged).
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none (legacy `BarcodeScannerView.*` and `scanner.tsx` stay untouched until `TASK-0209`).
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS`.
