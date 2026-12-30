# api-client (`packages/api-client`)

## Overview

Internal TypeScript API client (`@elumia/api-client`) consumed by `apps/mobile/` via `workspace:*`, providing typed `fetch`-based SDK functions and OpenAPI 3.1 models generated from `apps/api/` via `@hey-api/openapi-ts` per [ADR-0002](../../docs/architecture/adr/ADR-0002-session-persistence-web-client-contract.md).

## Interface

- `[package.json]` — Private ESM workspace package (`@elumia/api-client`, `main = "./dist/index.js"`, `types = "./dist/index.d.ts"`). Scripts: `generate` (`openapi-ts`), `build` (`tsc -p tsconfig.json`), `typecheck` (`tsc -p tsconfig.json --noEmit`).
- `[openapi.json]` — Deterministic FastAPI OpenAPI 3.1 schema exported by [export_openapi.py](../../apps/api/scripts/export_openapi.py) (40 routes / 57 operations across `/health`, `/v1/me`, `/v1/me/profile`, `/v1/me/body`, `/v1/exercises`, `/v1/exercises/{exercise_id}`, `/v1/exercises/{exercise_id}/insights`, `/v1/exercises/{exercise_id}/history`, `/v1/workouts`, `/v1/workouts/summary`, `/v1/workouts/{session_id}`, `/v1/workouts/{session_id}/duplicate`, `/v1/workout-templates`, `/v1/workout-templates/{template_id}`, `/v1/health/integrations/samsung-health`, `/v1/health/consent`, `/v1/health/samsung-health/exercise-imports`, `/v1/health/samsung-health/archive-imports`, `/v1/health/samsung-health/archive-imports/{generation}/chunks`, `/v1/health/samsung-health/archive-imports/{generation}/complete`, `/v1/health/data`, `/v1/external-activities/{record_id}`, `/v1/activity-history`, `/v1/nutrition/custom-foods`, `/v1/nutrition/custom-foods/{food_id}`, `/v1/nutrition/foods/search`, `/v1/nutrition/foods/barcode/{barcode}`, `/v1/nutrition/library`, `/v1/nutrition/library/{off_code}`, `/v1/nutrition/targets`, `/v1/nutrition/targets/suggestion`, `/v1/nutrition/summary`, `/v1/nutrition/diary`, `/v1/nutrition/diary/entries`, `/v1/nutrition/diary/entries/{entry_id}`, `/v1/nutrition/saved-meals`, `/v1/nutrition/saved-meals/from-slot`, `/v1/nutrition/saved-meals/{meal_id}`, `/v1/nutrition/saved-meals/{meal_id}/apply`, `/v1/observatory/weekly-briefing`, and their models).
- `[openapi-ts.config.ts]` — `@hey-api/openapi-ts` config (`input: './openapi.json'`, `output: './src/generated'`, plugins `['@hey-api/typescript', '@hey-api/sdk', '@hey-api/client-fetch']`).
- `[src/index.ts]` — Re-exports all 57 generated SDK functions (`healthCheckHealthGet`, `getMe`, `upsertMyProfile`, `getMyBodyData`, `upsertMyBodyData`, `deleteMyBodyData`, `listExercises`, `createExercise`, `updateExercise`, `deleteExercise`, `getExerciseInsights`, `listExerciseHistory`, `listWorkouts`, `createWorkout`, `getWorkout`, `updateWorkout`, `deleteWorkout`, `duplicateWorkout`, `getWorkoutSummary`, `listWorkoutTemplates`, `createWorkoutTemplate`, `getWorkoutTemplate`, `updateWorkoutTemplate`, `deleteWorkoutTemplate`, `getSamsungHealthIntegration`, `acceptHealthConsent`, `importSamsungHealthExercises`, `startHealthArchiveImport`, `importHealthArchiveChunk`, `completeHealthArchiveImport`, `deleteHealthData`, `getExternalActivity`, `listActivityHistory`, `listCustomFoods`, `createCustomFood`, `updateCustomFood`, `deleteCustomFood`, `searchOpenFoodFacts`, `lookupFoodByBarcode`, `listLibraryFoods`, `removeLibraryFood`, `getNutritionTargets`, `upsertNutritionTargets`, `getNutritionTargetsSuggestion`, `getNutritionDailySummary`, `getNutritionDiaryDay`, `createNutritionDiaryEntry`, `updateNutritionDiaryEntry`, `deleteNutritionDiaryEntry`, `listSavedMeals`, `createSavedMeal`, `createSavedMealFromSlot`, `getSavedMeal`, `updateSavedMeal`, `deleteSavedMeal`, `applySavedMeal`, `getWeeklyObservatoryBriefing`), generated request/response/error types, and `client` / `createClient` / `createConfig` helpers from `./generated`.
- `[tsconfig.json]` — Strict TypeScript config emitting ESM + `.d.ts` into `dist/`.

## Invariants

- **Generated code boundary:** Never edit `src/generated/` manually; re-export `openapi.json` from `apps/api/` and run `generate`.
- **Fresh-clone `dist/` prerequisite:** `dist/` is gitignored; run `pnpm --filter @elumia/api-client run build` before `apps/mobile/` typecheck, lint, tests, or Metro bundling.
- **CSV import body:** `importSamsungHealthExercises` is generated with `bodySerializer: null` and `Content-Type: text/csv`, so the `body` string is sent as raw text (no JSON quoting); `apps/mobile/` covers this in `health-import-csv-request.test.ts`.
- **Transport & secret neutrality:** Uses standard `fetch` with no hardcoded URLs or credentials; consumers configure `baseUrl` and Bearer interceptors at runtime (see [apps/mobile/src/lib/api.ts](../../apps/mobile/src/lib/api.ts)).

## Side Effects

- `generate` overwrites `src/generated/`; `build` writes compiled JS/DTS to gitignored `dist/`.
- Generated SDK functions issue runtime `fetch` requests to the configured `baseUrl`.

## Verification

From repo root:
- Drift check: `uv run --directory apps/api python scripts/export_openapi.py --check`
- Regenerate, build, and typecheck:
  ```bash
  uv run --directory apps/api python scripts/export_openapi.py
  pnpm --filter @elumia/api-client run generate
  pnpm --filter @elumia/api-client run build
  pnpm --filter @elumia/api-client run typecheck
  ```
