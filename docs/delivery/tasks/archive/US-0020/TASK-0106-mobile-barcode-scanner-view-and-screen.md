# TASK-0106: Mobile: Cross-Platform Barcode Scanner View & Scanner Screen

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0106`
- **Tracking Issue:** `#160`
- **Parent User Story:** `US-0020` (`#144`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0104`, `TASK-0105`
- **Size estimate:** `3 files / ~240 lines`

## Technical Objective

Implement platform-isolated `BarcodeScannerView.native.tsx` (`expo-camera` `CameraView` + `useCameraPermissions`, gated on `useIsFocused()` with a single-scan ref lock and denied/unavailable fallback card), `BarcodeScannerView.web.tsx` (zero `expo-camera` import; manual `EAN`/`UPC` input), and `(app)/nutrition/scanner.tsx` resolving barcodes via `lookupFoodByBarcode` (`AC-7`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0020-nutrition-core.md](../../../../designs/features/us-0020-nutrition-core.md) — Section 4.1 (`Platform isolation`; line 609) & Section 4.4 (`Barcode resolution`; lines 664–667)
  - `apps/mobile/src/app/(app)/nutrition/lookup.tsx` *(created in `TASK-0104`)*
- **Files to create / modify:**
  - Create `apps/mobile/src/features/nutrition/BarcodeScannerView.native.tsx`
  - Create `apps/mobile/src/features/nutrition/BarcodeScannerView.web.tsx`
  - Create `apps/mobile/src/app/(app)/nutrition/scanner.tsx`
  - Create `apps/mobile/src/features/nutrition/__tests__/barcode-scanner.test.tsx` *(test)*
- **Files NOT to touch:** `apps/mobile/package.json`, `apps/mobile/app.json`, `apps/mobile/src/app/(app)/nutrition/lookup.tsx`, `apps/api/**`.

## Execution Plan

1. Create `BarcodeScannerView.native.tsx` using `CameraView` (`barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e']`) and `useCameraPermissions`, gating `<CameraView>` mounting and scan callbacks on `useIsFocused()` with a single-scan ref lock, and rendering the Observatory fallback card (`Enter EAN/UPC Manually`, `Search by Name`, `+ Create Custom Food`) when permission is denied or camera is unavailable.
2. Create `BarcodeScannerView.web.tsx` with zero `expo-camera` import, rendering the manual `EAN`/`UPC` Observatory input panel directly.
3. Create `src/app/(app)/nutrition/scanner.tsx` resolving scanned/entered codes via `lookupFoodByBarcode` (opening the logging flow on match, or offering pre-filled `Create Custom Food` on `found === false`, with retryable `ErrorBanner` on `503`).
4. Add `barcode-scanner.test.tsx` mocking `expo-camera` to test permission granted/denied/unavailable, single-scan deduplication, `found === false` -> pre-filled Custom Food navigation, and Web manual fallback.

## Verification and Test Plan

- **Commands to run:**
  - `pnpm run typecheck:mobile`
  - `pnpm run lint:mobile`
  - `pnpm --filter mobile run test`
- **Expected verification outcomes:** Jest tests verify native permission states, `useIsFocused()` unmounting `<CameraView>`, duplicate-scan lock preventing double `lookupFoodByBarcode` calls, not-found -> `custom-foods/new` pre-fill, and Web component having zero `expo-camera` dependency. *(Note live camera scan requires a native dev build per `apps/mobile/AGENTS.md`.)*

## Security and Data Impact

- **Data / Auth / Storage:** Camera-only permission via `expo-camera`; barcode resolution routes exclusively through FastAPI (`lookupFoodByBarcode`).
- **Dependencies introduced:** `none` (`expo-camera` installed in `TASK-0105`)

## Risks and Rollback

- **Known risks:** Importing `expo-camera` in `.web.tsx` or failing to unmount `<CameraView>` on blur leaks native camera hardware or breaks Web bundling.
- **Rollback strategy:** Delete the 3 created files and `barcode-scanner.test.tsx`.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings).
