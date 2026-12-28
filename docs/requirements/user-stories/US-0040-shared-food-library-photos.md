# US-0040: Shared Food Library and Photos

- **ID:** `US-0040`
- **Tracking Issue:** `#444`
- **Status:** `In Review`
- **Priority:** `High`
- **Impacted Areas:** `supabase, api, api-client, mobile, docs`
- **Origin / Product Vision:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.8 (Shared food library, Personal food list, Food photos); user feedback of 2026-12-28
- **Related Designs / ADRs:** [ADR-0004](../../architecture/adr/ADR-0004-open-food-facts-proxy-in-process-cache-snapshots.md); `ADR-0005` (written by `TASK-0309`); [us-0020-nutrition-core.md](../../designs/features/us-0020-nutrition-core.md)

## Statement

**As a** user of Elumia
**I want** every food I scan or log to stay in the app, with its photo
**So that** I can find it again and recognize it at a glance

## Context

Today `Foods` lists only custom foods. A food found by barcode exists only as a snapshot inside the diary entry, so it cannot be reused from `Foods`. Open Food Facts also has photos, which the API does not request.

The diary request carries nutrition values sent by the client. They are safe inside the user's own diary, but must never reach a library that other users read.

**Personal list without a library row:** the personal list is keyed by user and Open Food Facts code. When the library has no row for a code yet, for example for foods logged before this story or while Open Food Facts is unreachable, `Foods` shows the values of the user's own latest snapshot, to that user only. This keeps the past foods without copying client values into the library.

## Acceptance Criteria

1. **AC-1 (Scan):** Given a barcode found on Open Food Facts, when the user scans it, then the food is in the shared library and in the user's `Foods`, even if it is not logged.
2. **AC-2 (Use):** Logging a food found by search, or adding it to a Saved Meal, puts it in the user's `Foods` at once and in the shared library when the server can download it. Search results that are not used are not stored.
3. **AC-3 (Trusted values):** The library holds only values the server downloaded from Open Food Facts. Values sent by a client never reach it. A test proves it with a request that carries false values.
4. **AC-4 (Isolation):** All signed-in users can read library foods. No user can insert, change, or delete them directly. Personal lists and custom foods are visible only to their owner. Nothing shows who added a food.
5. **AC-5 (Search):** Food search shows the user's custom foods, then library matches, then Open Food Facts results, with no duplicate code.
6. **AC-6 (Refresh):** Scanning a library food downloaded more than 30 days ago downloads it again. If that fails, the stored values are used. Diary entries and Saved Meals never change.
7. **AC-7 (Foods):** `Foods` lists library and custom foods together, newest use first, with search and pagination. Custom foods can be edited and deleted as today. A library food can be removed from the list, which changes neither the library nor the diary.
8. **AC-8 (Past foods):** Foods from Open Food Facts already in the user's diary or Saved Meals appear in `Foods` after the migration.
9. **AC-9 (Photos):** Foods show their photo in `Foods`, search results, the log sheet, and the food picker of Saved Meals. The API returns only `https://images.openfoodfacts.org` addresses. Without a photo, or when it does not load, a drawing takes its place. The source and licence (CC BY-SA) are shown.
10. **AC-10 (Open Food Facts down):** Logging a food that is already on screen still succeeds.

## Out of Scope

- Uploading or taking photos, and copying photo files to Supabase Storage.
- Editing library foods, reporting wrong values, and writing to Open Food Facts.
- A library filled in advance.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0020`; `ADR-0005` must be `Accepted` before `TASK-0310`
- **Technical and security constraints:** the two tables and their RLS need the user's approval of the exact design in `ADR-0005`; the library is a shared table, which `ADR-0004` excludes today; no HTTP request runs while a database connection is held (`ADR-0004`); a hosted database is migrated only by the user
- **New packages:** none.
- **Delivery order:** `US-0038` to `US-0045` run one at a time, in this order: several change the same files.

## Derived Tasks

Four PRs: 1/4 `docs` and `supabase` (`0309`–`0311`), 2/4 and 3/4 `apps/api` (`0312`–`0316`, `0317`–`0318`), 4/4 `apps/mobile` (`0319`–`0322`).

- [ ] [`TASK-0309`](../../delivery/tasks/archive/US-0040/TASK-0309-docs-adr-shared-food-library-photos.md) (`#458`)
- [ ] [`TASK-0310`](../../delivery/tasks/archive/US-0040/TASK-0310-supabase-shared-food-library.md) (`#459`)
- [ ] [`TASK-0311`](../../delivery/tasks/archive/US-0040/TASK-0311-supabase-personal-food-list.md) (`#460`)
- [ ] [`TASK-0312`](../../delivery/tasks/archive/US-0040/TASK-0312-api-open-food-facts-photos.md) (`#461`)
- [ ] [`TASK-0313`](../../delivery/tasks/archive/US-0040/TASK-0313-api-library-on-barcode-scan.md) (`#462`)
- [ ] [`TASK-0314`](../../delivery/tasks/archive/US-0040/TASK-0314-api-library-on-food-use.md) (`#463`)
- [ ] [`TASK-0315`](../../delivery/tasks/archive/US-0040/TASK-0315-api-personal-food-list.md) (`#464`)
- [ ] [`TASK-0316`](../../delivery/tasks/archive/US-0040/TASK-0316-api-remove-personal-food.md) (`#465`)
- [ ] [`TASK-0317`](../../delivery/tasks/archive/US-0040/TASK-0317-api-search-library-first.md) (`#466`)
- [ ] [`TASK-0318`](../../delivery/tasks/archive/US-0040/TASK-0318-api-diary-entry-photos.md) (`#467`)
- [ ] [`TASK-0319`](../../delivery/tasks/archive/US-0040/TASK-0319-mobile-food-thumbnail.md) (`#468`)
- [ ] [`TASK-0320`](../../delivery/tasks/archive/US-0040/TASK-0320-mobile-foods-view-library.md) (`#469`)
- [ ] [`TASK-0321`](../../delivery/tasks/archive/US-0040/TASK-0321-mobile-food-photos-lookup-log.md) (`#470`)
- [ ] [`TASK-0322`](../../delivery/tasks/archive/US-0040/TASK-0322-mobile-saved-meal-picker-library.md) (`#471`)

## Definition of Ready Checklist

- [ ] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
