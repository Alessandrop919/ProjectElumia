# US-0032: First Light Nutrition

- **ID:** `US-0032`
- **Tracking Issue:** `#313`
- **Status:** `In Review`
- **Priority:** `High`
- **Impacted Areas:** `mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Sections 3.4 and 3.8 (as amended by this story)
- **Related Designs / ADRs:** [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) Sections 2–10 and 12; [us-0020-nutrition-core.md](../../designs/features/us-0020-nutrition-core.md)

## Statement

**As a** user tracking my daily food intake
**I want** the Nutrition diary, food search, barcode scanner, saved meals, custom foods, daily targets, and quick-log food shortcuts to use the First Light visual language
**So that** logging meals feels calm, fast, and consistent with `Home` and `Weekly Briefing` while keeping every current route and API contract

## Context

`Home` (`US-0030`) and `Weekly Briefing` (`US-0031`) use First Light, while the `Nutrition` tab and its six pushed screens still use the Observatory look (`ObservatoryCard`, section codes, bracketed tags, `IBM Plex Sans` / `JetBrains Mono`). This story rebuilds every `Nutrition` screen and sheet with First Light primitives and celestial components, positions `Toast` above the bottom dock with `Undo` support on Nutrition actions, and upgrades the dock's `QuickLogSheet` in `Food` mode with meal chips, inline search/scan, one-tap Saved Meals, and "Same as yesterday" using existing API endpoints only.

Routes, query parameters, API contracts, validation limits, snapshot immutability, barcode normalization, and Samsung Health independence stay unchanged. No new packages, endpoints, or schema changes are introduced.

## Layout

### Nutrition Diary (`/(app)/nutrition?view=diary`)

```text
Nutrition                                      [Targets]

[      Diary      |     Meals      |     Foods     ]

(<)                 Today, 25 Dec                  (>)
                    Jump to today (when not today)

                   ( Day Planet )
               820  kcal left
                    1,410 of 2,230 eaten

   ● Protein        ● Carbs          ● Fat
  112 / 150 g      148 / 250 g      44 / 70 g

Breakfast                              540 kcal   (+)
  Greek yogurt 0% · 200 g · Open Food Facts · P 20.4g · C 7.2g · F 0.8g   118 kcal
  Rolled oats · 60 g · Custom · P 7.9g · C 40.6g · F 3.9g                 227 kcal
  [Apply meal]  [Save as meal]
```

From `960px`, the date navigator, `DayPlanet`, main number, and macro row stay in the left column (`1.35fr`), and the four meal slots sit in the right column (`1fr`). The sky continues behind the dock on `/(app)/nutrition`; pushed sub-screens keep the dock hidden as today.

## Acceptance Criteria

1. **AC-1 (Nutrition tab shell & sky):** Given `/(app)/nutrition`, when it opens, then it shows the `Nutrition` heading, a `Targets` button in the header (on Diary), and the First Light `SegmentedControl` switching between `Diary`, `Meals`, and `Foods` via route params (`view`, `date`, `apply_date`, `apply_slot`). The sky continues behind the dock on phones and on the left bar from `960px`.
2. **AC-2 (Diary day view):** Given the `Diary` view, when a day loads (`getNutritionDiaryDay`), then the user can step backward and forward by calendar date and jump back to `today_date` when viewing another day. Daily calories and macros render with `DayPlanet` and the selectable `Protein / Carbs / Fat` row (same interaction as `Home`); when targets are unconfigured, the planet stays dark and offers `Set targets`. Each of the four meal slots (`Breakfast`, `Lunch`, `Dinner`, `Snacks`) lists its entries (name, plain source label `Custom` / `Open Food Facts`, quantity, derived macros), shows its subtotal, and provides `+` (add food to that slot), `Apply meal`, and (when the slot has entries) `Save as meal`.
3. **AC-3 (Edit & delete diary entry with Undo):** Given a logged diary entry, when the user taps it, then a First Light `BottomSheet` opens with live scaled calories and macros, quantity input (`0.1–5,000 g`, dot or comma), `ChipGroup` for meal slot, `Save`, `Cancel`, and `Delete`. Saving updates the diary; deleting removes the entry, reloads the day, and shows a `Toast` above the dock with `Undo` (which re-creates the entry from its saved snapshot via `createNutritionDiaryEntry`). Concurrent submissions are blocked.
4. **AC-4 (Daily targets screen):** Given `/(app)/nutrition/targets`, when it loads, then whole calories (`500–15,000 kcal`) and macros (`0–2,000 g`, max 1 decimal) are edited with First Light `TextField`s. Validation errors appear on their fields, server field errors map back, `Back`/`Cancel` return to the previous screen (or diary), and while saving controls are disabled.
5. **AC-5 (Food lookup & logging):** Given `/(app)/nutrition/lookup?date=&slot=`, when the user searches (350ms debounce) or enters an `EAN`/`UPC` barcode (`8|12|13|14` digits), then Custom Foods (with `Load more` pagination) and Open Food Facts results load independently. An Open Food Facts error (e.g. `503`) shows a clear message without blocking Custom Foods. Native platforms show `Scan barcode`; Web hides it and offers manual barcode entry. A barcode not found offers `Create custom food` pre-filled with the code and any stub name/brand. Selecting any food opens the shared First Light `LogFoodSheet` (`BottomSheet`) with live scaled preview, `100 g` default quantity (`0.1–5,000 g`), and meal slot `ChipGroup`.
6. **AC-6 (Barcode scanner):** Given `/(app)/nutrition/scanner?date=&slot=`, then native builds keep `expo-camera` (`ean13`, `ean8`, `upc_a`, `upc_e`, camera-only permission, unmount on blur, `onMountError` fallback) and collapsible manual barcode entry; Web shows manual barcode entry without importing `expo-camera`. Matches open the shared `LogFoodSheet` and return to the diary on the target date after logging; misses offer `Create custom food` and `Scan again`.
7. **AC-7 (Custom foods list & CRUD):** Given `Foods` and `/(app)/nutrition/custom-foods/{new,[id]}`, then the user can search (200ms debounce), paginate (`Load more`), create, edit, and delete private custom foods. Deletion asks confirmation via First Light `Dialog`. Form validation (`name` `1–120`, optional `brand` `1–80`, optional `barcode` `8|12|13|14` digits, `kcal/100g` `0–1200`, macros `0–100`) and `return_to` redirect stay identical.
8. **AC-8 (Saved meals list, capture, editor & apply):** Given `Meals` and `/(app)/nutrition/saved-meals/{new,[id]}`, then the user can list saved meals, apply any meal via the shared First Light `ApplySavedMealSheet` (`BottomSheet` with date input, prev/next day steppers, and slot `ChipGroup`, showing a `Toast` with `Undo` on success), create from scratch or capture a diary slot (`from_date`/`from_slot`), edit items (live macro rollup, `1–30` item cap, reorder up/down, remove, add via `BottomSheet` food picker), guard unsaved changes via First Light `Dialog` + `BackHandler`, and delete via First Light `Dialog`.
9. **AC-9 (Toast above dock):** Given `ToastProvider`, when a toast is shown while the bottom dock is visible, then the toast sits above the dock (`dockReservedSpace`) and never covers it. When the dock is hidden or vertical on the left, the toast sits above the bottom safe area.
10. **AC-10 (States, focus reload & errors):** First loads show `Skeleton`s instead of spinners. Errors use `LoadError` with retry and preserve already-loaded data. Empty lists use `EmptyState` with the `Orrery` figure. `401` responses show no error. Stale responses never overwrite newer ones, and focus reloads keep diary, saved meals, and custom foods current.
11. **AC-11 (Layout & accessibility):** One column up to `560px`, two columns (`1.35 : 1`) from `960px` on `Diary`. Every touch target is at least `44 × 44`, no information depends on color alone, every screen/section has a heading, icon buttons have accessible names naming action and object, and screens stay usable at `200%` text size.
12. **AC-12 (Regression & visual check):** Routes, query params, and API contracts do not change. Zero legacy imports (`@/components/*`, `@/features/theme/tokens`, `ConfirmModal`) remain in `nutrition/` screens or components. `testID` values stay on surviving elements; removed ones are listed in each screen-replacement task and summarized in "Removed from Nutrition" below. Full mobile checks (`typecheck:mobile`, `lint:mobile`, `jest`) pass. Signed-in screens are visually checked at `390px` and desktop in `umbra` and `aphelion`, and once across the other 8 themes, before merge.
13. **AC-13 (Quick-log 1-tap Saved Meals & "Same as yesterday"):** Given the dock's `QuickLogSheet` in `Food` mode, when the user chooses a meal slot chip, then before typing a query the sheet lists `Same as yesterday's <meal>` (when yesterday's slot has entries) and the user's Saved Meals as 1-tap actions, alongside inline food search and a scan shortcut. Logging adds the entry/entries to today's selected slot via existing endpoints and shows a `Toast` above the dock with `Undo` (deleting the created entry IDs).

## Removed from Nutrition

- Observatory section codes (`PRECISION LOG // NUTRITION`, `NUT.00`–`NUT.03`, `SLT.01`–`SLT.04`, `LKP.01`–`LKP.03`, `SCN.01`–`SCN.02`, `MLS.00`–`MLS.02`, `FOD.00`–`FOD.02`, `LOG.01`, `ENT.01`, `GUARD //`).
- Bracketed tags (`[custom]`, `[off]`, `[SOURCE // DIARY SLOT]`) and telemetry labels (`CONFIGURED`, `UNCONFIGURED`, `WEB INPUT`). Plain words (`Custom`, `Open Food Facts`) replace them.
- Linear KPI progress bars on the diary intake card (`diary-intake-*-track`, `diary-intake-*-bar`). `DayPlanet` and the selectable macro row replace them.
- Full-screen / inline `ActivityIndicator` loading rows. `Skeleton` replaces them.
- Duplicate `ApplySavedMealModal` and `LogScannedFoodSheet` implementations (consolidated into shared First Light `BottomSheet`s).

## Out of Scope

- Any backend API, OpenAPI, database schema, RLS, or dependency change.
- Micronutrients, meal photos, hydration, or multi-day nutrition charts.
- Migrating `Workouts`, `Profile`, or `Auth` screens (`US-0033`–`US-0035`) or removing legacy components still used by unmigrated tabs (`US-0036`).

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0029`, `US-0030`, `US-0031`; amends the view of `US-0020` AC-3 and AC-6 through AC-10 (data, rules, routes, and endpoints unchanged).
- **Constraints:** old and new components never share a screen; build new views/sheets apart (previewed in the kit) and swap each screen in one atomic task.

## Derived Tasks

<!-- Populated by scripts/task-sync.mjs create-issue -->
- [ ] [`TASK-0203`](../../delivery/tasks/archive/US-0032/TASK-0203-docs-first-light-nutrition-approved-texts.md) (`#314`)
- [ ] [`TASK-0204`](../../delivery/tasks/archive/US-0032/TASK-0204-mobile-toast-above-dock.md) (`#315`)
- [ ] [`TASK-0205`](../../delivery/tasks/archive/US-0032/TASK-0205-mobile-shared-log-food-sheet.md) (`#316`)
- [ ] [`TASK-0206`](../../delivery/tasks/archive/US-0032/TASK-0206-mobile-shared-apply-saved-meal-sheet.md) (`#317`)
- [ ] [`TASK-0207`](../../delivery/tasks/archive/US-0032/TASK-0207-mobile-replace-nutrition-targets.md) (`#318`)
- [ ] [`TASK-0208`](../../delivery/tasks/archive/US-0032/TASK-0208-mobile-replace-barcode-scanner-view.md) (`#319`)
- [ ] [`TASK-0209`](../../delivery/tasks/archive/US-0032/TASK-0209-mobile-replace-nutrition-scanner.md) (`#320`)
- [ ] [`TASK-0210`](../../delivery/tasks/archive/US-0032/TASK-0210-mobile-food-lookup-sections.md) (`#321`)
- [ ] [`TASK-0211`](../../delivery/tasks/archive/US-0032/TASK-0211-mobile-replace-nutrition-lookup.md) (`#322`)
- [ ] [`TASK-0212`](../../delivery/tasks/archive/US-0032/TASK-0212-mobile-custom-food-form-view.md) (`#323`)
- [ ] [`TASK-0213`](../../delivery/tasks/archive/US-0032/TASK-0213-mobile-replace-custom-food-screens.md) (`#324`)
- [ ] [`TASK-0214`](../../delivery/tasks/archive/US-0032/TASK-0214-mobile-saved-meal-food-picker-sheet.md) (`#325`)
- [ ] [`TASK-0215`](../../delivery/tasks/archive/US-0032/TASK-0215-mobile-saved-meal-items-section.md) (`#326`)
- [ ] [`TASK-0216`](../../delivery/tasks/archive/US-0032/TASK-0216-mobile-saved-meal-editor-view.md) (`#327`)
- [ ] [`TASK-0217`](../../delivery/tasks/archive/US-0032/TASK-0217-mobile-replace-saved-meal-screens.md) (`#328`)
- [ ] [`TASK-0218`](../../delivery/tasks/archive/US-0032/TASK-0218-mobile-edit-diary-entry-sheet.md) (`#329`)
- [ ] [`TASK-0219`](../../delivery/tasks/archive/US-0032/TASK-0219-mobile-first-light-diary-view.md) (`#330`)
- [ ] [`TASK-0220`](../../delivery/tasks/archive/US-0032/TASK-0220-mobile-first-light-saved-meals-view.md) (`#331`)
- [ ] [`TASK-0221`](../../delivery/tasks/archive/US-0032/TASK-0221-mobile-first-light-custom-foods-view.md) (`#332`)
- [ ] [`TASK-0222`](../../delivery/tasks/archive/US-0032/TASK-0222-mobile-replace-nutrition-root-screen.md) (`#333`)
- [ ] [`TASK-0223`](../../delivery/tasks/archive/US-0032/TASK-0223-mobile-quick-log-nutrition-actions.md) (`#334`)
- [ ] [`TASK-0224`](../../delivery/tasks/archive/US-0032/TASK-0224-mobile-upgrade-quick-log-sheet.md) (`#335`)
- [ ] [`TASK-0225`](../../delivery/tasks/archive/US-0032/TASK-0225-mobile-remove-legacy-nutrition-panels.md) (`#336`)

## Definition of Ready Checklist

- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md).
