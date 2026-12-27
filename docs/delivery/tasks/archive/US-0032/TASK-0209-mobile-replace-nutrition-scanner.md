# TASK-0209: Mobile: Replace NutritionScannerScreen with First Light

- **ID:** `TASK-0209`
- **Tracking Issue:** `#320`
- **Parent User Story:** `US-0032` (`pending`)
- **Status:** `Done`
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `TASK-0205`, `TASK-0208`
- **Size estimate:** `4 files / ~250 lines`
- **Planned PR:** 2/5, into `feat/frontend-overhaul`

## Technical Objective

Replace `apps/mobile/src/app/(app)/nutrition/scanner.tsx` with First Light `Screen`, `IconButton` back, `LoadError`, `Skeleton`, `ScannerView`, and shared `LogFoodSheet` (removing legacy `BarcodeScannerView.*` and duplicate `LogScannedFoodSheet`).

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, [US-0032](../../../../requirements/user-stories/US-0032-first-light-nutrition.md) AC-6, AC-10, AC-11, `apps/mobile/src/app/(app)/nutrition/scanner.tsx`, `apps/mobile/src/features/nutrition/ScannerView.d.ts`, `apps/mobile/src/features/nutrition/LogFoodSheet.tsx`
- **Files to create / modify:** `apps/mobile/src/app/(app)/nutrition/scanner.tsx`, `apps/mobile/src/features/nutrition/__tests__/barcode-scanner.test.tsx`, remove `apps/mobile/src/features/nutrition/BarcodeScannerView.d.ts`, `apps/mobile/src/features/nutrition/BarcodeScannerView.native.tsx`, `apps/mobile/src/features/nutrition/BarcodeScannerView.web.tsx`
- **Files NOT to touch:** `apps/mobile/src/components/**`, `apps/mobile/src/features/theme/tokens.ts`

## Execution Plan

1. Rebuild `scanner.tsx` using `Screen`, `IconButton` back, `ScannerView`, `Skeleton`, `LoadError`, not-found recovery panel (`Create custom food` with prefill + `Scan again`), and shared `LogFoodSheet`; import `firstRouteParam` from `formatting.ts`.
2. Preserve pause conditions, barcode regex validation, stale-request guard, `401` silence, and post-log navigation (`dismissTo` / `replace` to diary on target date).
3. Remove `BarcodeScannerView.{d.ts,native.tsx,web.tsx}`, adapt `barcode-scanner.test.tsx` (removing legacy `scanner-target-tag`, `scanner-permission-loading-card`, `scanner-fallback-card`, `scanner-camera-card`, `scanner-web-card` expectations), and run mobile checks.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`
- **Expected verification outcomes:** All barcode scanner tests pass (found, not-found with prefill, validation error, lookup error, camera permission/fallback, web mode) with zero legacy imports.

## Security and Data Impact

- **Data / Auth / Storage:** none.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** none.
- **Rollback strategy:** revert the task commit.

## Review

- [x] Independent review verdict: `PASS`.
