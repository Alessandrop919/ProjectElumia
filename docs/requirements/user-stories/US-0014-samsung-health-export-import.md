# US-0014: Samsung Health Export Import & External Activities

> **Note (Partially Superseded):** The look and layout of the `Workouts` screens described here are replaced by [US-0033](US-0033-first-light-workouts.md). Data, rules, routes, and endpoints are unchanged.

> **Note (Partially Superseded):** The look and layout of the `Integrations` and consent screens are replaced by [US-0034](US-0034-first-light-profile-integrations.md). Data, rules, routes, endpoints, and the consent text are unchanged.

> **Note (Partially Superseded):** The consent text and the one-time acceptance are replaced by [US-0037](US-0037-health-consent-versioning.md) (versioned consent).

- **ID:** `US-0014`
- **Tracking Issue:** `#68`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `High`
- **Impacted Areas:** `supabase, api, api-client, mobile, docs`
- **Origin / Product Vision:** [docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 1 (Phase 6) and Section 3.7 (*Health Data Integration*)
- **Related Designs / ADRs:** [ADR-0003](../../architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md) (`Accepted`), [us-0014-samsung-health-export-import.md](../../designs/features/us-0014-samsung-health-export-import.md) (`Approved`); [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md) (`Approved`), [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

## Statement

**As an** authenticated ProjectElumia user who records workouts with a Samsung Galaxy Watch
**I want** to import the workout sessions from my Samsung Health export into Elumia
**So that** my watch workout history is stored in my private archive and visible next to my Elumia workouts

## Context

Samsung Health offers no cloud API to third parties, and Android Health Connect usually holds only data written after Samsung Health was connected to it. The Samsung Health personal-data export ("Download personal data") is the only channel that holds the complete history. This story builds the smallest end-to-end slice: the private Health Data Archive, consent, the import of workout sessions only, and their display as read-only External Activities. Other export categories follow in `US-0019`, and continuous sync in `US-0018`.

**Terms**

- **Export:** the ZIP file produced by Samsung Health's "Download personal data". It holds one CSV file per data category, whose first line is metadata and second line is the header, plus JSON files with per-record details. Every record has a stable identifier, `datauuid`, and a UTC offset, `time_offset`.
- **Health Data Archive:** the private per-user store of imported records: one row per source record, holding the source, the data type, start and end times, the original UTC offset, the source record identifier, and the complete original payload.
- **External Activity:** a read-only workout session derived from an archived record.

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

### Consent and Integrations screen

1. **AC-1 (Consent required):** Given a user without recorded health data consent, when they open the import, then a consent screen states which health data is stored and how to delete it, and the import starts only after explicit acceptance. The API rejects any import from a user without consent with `403`.
2. **AC-2 (Consent recorded):** Given a user who accepts, when consent is saved, then its time is stored and the consent screen is not shown again.
3. **AC-3 (Integrations screen):** Given the `Profile` tab, when the user opens `Integrations`, then a Samsung Health entry shows whether consent was given, the time of the last import, and the number of imported External Activities, with loading, empty, and retryable error states.

### Import

4. **AC-4 (File selection):** Given the import on Web or Android, when the user selects a Samsung Health export ZIP, then the app opens the ZIP on the device, finds the workout sessions CSV, named `com.samsung.shealth.exercise.<timestamp>.csv` with only digits as `<timestamp>` (sibling files such as `com.samsung.shealth.exercise.weather.<timestamp>.csv` do not match), and sends only that file to the API. A ZIP without that file is rejected on the device with a clear message, and nothing is sent.
5. **AC-5 (Server validation):** Given an uploaded file, when FastAPI parses it, then it validates the metadata line, the header, and every row. Rows with an invalid identifier, start time, end time, or UTC offset are skipped and counted. A file that is not a Samsung Health exercise CSV, or that exceeds the size limit set by the technical design, is rejected with `422 validation_error` and nothing is written. The original file is never stored.
6. **AC-6 (Archive and source filter):** Given valid rows, when the import completes, then each row written by Samsung Health (`com.sec.android.app.shealth`) is stored as one archive record with its complete original row as payload, and rows from other sources are skipped and counted.
7. **AC-7 (Idempotent re-import):** Given records already imported, when the user imports the same or a newer export, then records are matched by source, data type, and `datauuid`: new records are added, changed records are updated, and no duplicate is created.
8. **AC-8 (Import result):** Given a completed import, when the result is shown, then it reports the number of records added, updated, and skipped, and a failure keeps already committed records and can be retried.

### External Activities

9. **AC-9 (Projection):** Given an archived workout session, when it is read, then the External Activity exposes: the normalized Elumia activity type and the original Samsung type code, start and end, duration, distance, calories, and average, minimum, and maximum heart rate. Missing values stay empty. The normalized type list and the code mapping are defined in the technical design; unknown codes map to `other`.
10. **AC-10 (Times):** Given an External Activity, when it is displayed, then its times are shown in the local time of its original UTC offset, not in the profile timezone.
11. **AC-11 (History):** Given the `Workouts` tab with `History` selected, when the list loads, then External Activities appear among Elumia sessions in date order, each with a Samsung Health source badge, and display distance according to `profiles.unit_system`.
12. **AC-12 (Read-only detail):** Given an External Activity in the history, when the user opens it, then a detail screen shows every projected value and offers no edit, duplicate, save-as-template, or delete action.
13. **AC-13 (No effect on workout statistics):** Given imported External Activities, when the Weekly Workout Summary, the weekly streak, and personal records are computed, then External Activities are not counted.

### Deletion, isolation, and platforms

14. **AC-14 (Delete imported data):** Given imported data, when the user selects `Delete imported data` in `Integrations` and confirms, then every archived record and External Activity of that user is permanently deleted, while consent and Elumia workouts are unchanged.
15. **AC-15 (Isolation):** Given two authenticated users, when either one reads, imports, or deletes health data, then only their own consent, archive records, and External Activities are accessible, enforced both by the API and by PostgreSQL `FORCE ROW LEVEL SECURITY`. Archive rows have no update or delete path other than the import, AC-14, and the Health Connect sync defined in `US-0018`. Deleting the user account cascades to the consent, archive records, External Activities, and any import state.
16. **AC-16 (Platforms):** Given imported data, when the user signs in on iOS, Android, or Web, then External Activities are visible read-only. The import is offered on Web and Android only.

### Integration

17. **AC-17 (Contract and regression):** Given the completed story, when the checks mandated by the impacted areas run, then the OpenAPI export has no drift, `@elumia/api-client` builds, and API, RLS integration, and mobile tests pass. Elumia workout history, templates, the Weekly Workout Summary, and personal records behave as before for users without imported data.

## Out of Scope

- Every export category other than workout sessions, and the per-record JSON files, including heart rate samples recorded during workouts — `US-0019`.
- Chunked, resumable import with progress — `US-0019`.
- Health Connect sync and the `Disconnect` action — `US-0018`.
- Views of daily data, heart rate charts, and automatic matching with Elumia workouts — future ideas `US-0015`, `US-0016`, `US-0017`.
- Editing, deleting single records, or converting External Activities into Elumia sessions.
- Sources other than Samsung Health, and storing the original export file.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0004` (`Done`), ADR-0001, ADR-0002. ADR-0003 (`Accepted`) and the US-0014 technical design (`Approved`).
- **Technical and security constraints:**
  - New tables and RLS policies: approved with the technical design (decision `P2`, Section 1 only).
  - Approved new dependencies: `expo-document-picker`, `fflate`, and `expo-file-system` (`apps/mobile`, decision `P1`). Any other dependency needs separate approval.
  - Health data is sensitive personal data: it is never logged, never placed in URLs, and never sent anywhere other than the Elumia API.
  - All payloads are validated at the API and database boundaries; the import must stay within the request time and size limits set by the technical design.
  - The experience follows [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md).

## Open Points for Technical Design

All resolved in the technical design (decisions `D1` to `D5`):

- The normalized Elumia activity type list and the Samsung type code mapping.
- The upload size limit and request time budget for the workout sessions CSV.
- Whether External Activities are a database view or a table derived from the archive.
- How the `Workouts` history merges and pages Elumia sessions and External Activities.
- How the app reads the bytes of the selected ZIP on Android and Web. If this needs `expo-file-system` or any other package, it must be approved before the story is `Ready`.

## Derived Tasks

- [x] [`TASK-0040`](../../delivery/tasks/archive/US-0014/TASK-0040-supabase-health-data-archive-schema-rls.md) (`#69`) — Create Health Data Archive Tables (Consents, Records, External Activities, Imports), FORCE RLS & Integration Tests (`supabase`)
- [x] [`TASK-0041`](../../delivery/tasks/archive/US-0014/TASK-0041-api-samsung-exercise-csv-parser-projection.md) (`#70`) — Samsung Exercise CSV Parser, Activity Type Mapping & Projection (Pure Functions) (`apps/api`)
- [x] [`TASK-0042`](../../delivery/tasks/archive/US-0014/TASK-0042-api-health-consent-integration-delete.md) (`#71`) — Health Consent, Integration Status & Delete-All Endpoints (`apps/api`)
- [x] [`TASK-0043`](../../delivery/tasks/archive/US-0014/TASK-0043-api-samsung-health-exercise-import.md) (`#72`) — Samsung Health Exercise Import Endpoint: Streaming Body Cap, Consent Check & Idempotent Upsert (`apps/api`)
- [x] [`TASK-0044`](../../delivery/tasks/archive/US-0014/TASK-0044-api-external-activity-detail-activity-history.md) (`#73`) — External Activity Detail and Merged Activity History Endpoints (`apps/api`)
- [x] [`TASK-0045`](../../delivery/tasks/archive/US-0014/TASK-0045-api-client-health-openapi-codegen.md) (`#74`) — OpenAPI Export & @elumia/api-client Regeneration for Health Data Operations (`packages/api-client`)
- [x] [`TASK-0046`](../../delivery/tasks/archive/US-0014/TASK-0046-mobile-health-dependencies-consent-integrations.md) (`#75`) — Mobile Dependencies, Consent & Integrations Screens (`apps/mobile`)
- [x] [`TASK-0047`](../../delivery/tasks/archive/US-0014/TASK-0047-mobile-samsung-export-zip-import-flow.md) (`#76`) — Mobile ZIP Selection, CSV Extraction, Upload & Result (`apps/mobile`)
- [x] [`TASK-0048`](../../delivery/tasks/archive/US-0014/TASK-0048-mobile-external-activities-history-detail.md) (`#77`) — Mobile External Activities in History & Read-only Detail (`apps/mobile`)
- [x] [`TASK-0049`](../../delivery/tasks/archive/US-0014/TASK-0049-egm-readme-contracts-docs-sync-us-0014.md) (`#78`) — Sync EGM README.md Contracts & docs/INDEX.md for US-0014 (`docs`)

## Definition of Ready Checklist

- [x] Product scope approved in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.7).
- [x] Testable acceptance criteria and explicit *Out of Scope* defined.
- [x] ADR-0003 `Accepted` and technical design approved, including schema and RLS changes, with the open points above resolved.
- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
