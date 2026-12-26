# US-0019: Full Health Data Archive from the Samsung Health Export

> **Note (Partially Superseded):** The look and layout of the `Integrations` and consent screens are replaced by [US-0034](US-0034-first-light-profile-integrations.md). Data, rules, routes, endpoints, and the consent text are unchanged.

> **Note (Partially Superseded):** The consent text and the one-time acceptance are replaced by [US-0037](US-0037-health-consent-versioning.md) (versioned consent).

- **ID:** `US-0019`
- **Tracking Issue:** `#82`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `Medium`
- **Impacted Areas:** `api, api-client, mobile, supabase, docs` (`supabase`: table `app.health_archive_imports`, decision `S1`)
- **Origin / Product Vision:** [docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 1 (Phase 8) and Section 3.7 (*Health Data Integration*)
- **Related Designs / ADRs:** [US-0014](US-0014-samsung-health-export-import.md) (`Done`), [ADR-0003](../../architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md) (`Accepted`), [US-0014 technical design](../../designs/features/us-0014-samsung-health-export-import.md) (`Approved`), [US-0019 technical design addendum](../../designs/features/us-0019-full-health-data-archive.md) (`Approved`)

## Statement

**As an** authenticated ProjectElumia user who records health data with a Samsung Galaxy Watch
**I want** every health data category of my Samsung Health export archived in Elumia
**So that** I keep a complete history of my health data for future analysis

## Context

`US-0014` imports only the workout sessions CSV, which is small enough for one request. A real export is about 460 MB uncompressed and about 31,000 files: 48 category CSV files plus JSON files with per-record details. The largest part is the per-second heart rate recorded during workouts. This story imports everything else into the existing Health Data Archive (`app.health_records`), using the same client-driven upload, split into chunks that can be resumed. It adds no new screens for the data: views come later (`US-0015`, `US-0016`).

The archive size is the main risk: the Supabase free plan offers 500 MB of database storage, close to the uncompressed export size. The storage measurement is therefore the first step of the technical design addendum, before any implementation.

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

1. **AC-1 (Categories):** Given an export, when it is imported, then every category CSV is archived except the excluded ones listed in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) Section 3.7. Each record keeps its complete original row as payload, its data type (the category name), start and end times in UTC with the original UTC offset, and `datauuid`. The technical design addendum defines the times and the record identifier for categories that lack start and end times or a `datauuid`, and the source rule for categories without a source column. Rows from sources other than Samsung Health are skipped and counted, as in `US-0014` AC-6.
2. **AC-2 (Per-record files):** Given a CSV row that references JSON files under `jsons/`, when it is imported, then their content, such as the heart rate samples of a workout, is stored in `payload.files` of the same archive record and not as separate rows per sample. A JSON file whose record is not in the archive is skipped and counted. Workout session records imported by `US-0014` receive their files without losing any existing data.
3. **AC-3 (Unknown categories):** Given an export that contains a category not known when this story was written, when it is imported, then it is archived generically with its original category name, without failing the import.
4. **AC-4 (Chunked upload):** Given a full export, when the user imports it, then the app sends it in chunks, each holding either whole files or a range of rows of one CSV with its header repeated, so the server never reassembles files. Every chunk stays within the size and time limits set by the technical design addendum. FastAPI validates every chunk at the boundary as in `US-0014` and rejects an oversized chunk with `422` before taking a database connection.
5. **AC-5 (Progress):** Given an import in progress, when the user looks at the import screen, then it shows the committed chunks over the total, by category and overall, and a `Cancel` action stays available and responsive for the whole import.
6. **AC-6 (Resume):** Given an import interrupted by a network error, an app restart, or `Cancel`, when the user selects the same export again, then chunks already committed are not sent again and the import continues from the first missing chunk. The resume state is kept on the device; if it is lost, sending chunks again stays correct by AC-7.
7. **AC-7 (Idempotency):** Given any chunk sent twice, or a newer export imported later, when it is processed, then records are matched by source, data type, and `datauuid` with no duplicates, as in `US-0014`. Importing an older export never overwrites newer data.
8. **AC-8 (Result):** Given a completed import, when the result is shown, then it reports per category the number of records added, updated, unchanged, and skipped, and the `Integrations` screen shows the total archived records and the time of the last completed import.
9. **AC-9 (Consent and privacy):** Given a user without health data consent, when any chunk is sent, then the API responds `403`. For every user, error responses and logs never contain cell values or JSON file content.
10. **AC-10 (Storage measurement):** Given the export used for verification, when it has been fully imported in a local environment, then the space used by the archive tables is measured and recorded in the technical design addendum, and stays within the budget that addendum sets for the Supabase free plan. If it exceeds the budget, the story becomes `Blocked` and the overrun is reported to the user.
11. **AC-11 (Deletion and isolation):** Given archived records of all categories, when the user deletes imported data or another user tries to access them, then `US-0014` AC-14 and AC-15 hold for every category. If the user deletes imported data while an import is in progress, the import stops and recreates no deleted record.
12. **AC-12 (Contract and regression):** Given the completed story, when the checks mandated by the impacted areas run, then the OpenAPI export has no drift, `@elumia/api-client` builds, and API, RLS integration, and mobile tests pass. `US-0014` External Activities behave as before.

## Out of Scope

- Views, charts, or statistics of the archived data — `US-0015`, `US-0016`.
- Health Connect sync — `US-0018`.
- Background or server-side asynchronous processing.
- Server-side import job state beyond the current import generation, which only stops an import after `Delete imported data` (design addendum, `S1`): the resume state lives on the device.
- Storing the original export file.

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0014` (`Done`), ADR-0003 (`Accepted`), the US-0019 technical design addendum (`Approved`).
- **Technical and security constraints:**
  - The client-driven chunked upload is a deliberate shortcut recorded in ADR-0003: if imports become too slow or unreliable, a worker is evaluated through a new ADR.
  - Any schema change requires explicit human approval before a migration is written.
  - No new dependency is approved by this story: the device resume state uses already installed APIs (`localStorage` on Web, `expo-file-system` on Android).
  - Health data is never logged, never placed in URLs, and never sent anywhere other than the Elumia API.

## Derived Tasks

The technical design addendum (`docs`) is approved and is not a task. Each task touches one area and stays near 300 changed lines, tests excluded:

- [ ] TASK-0050 — Supabase: `app.health_archive_imports` table (`S1`), FORCE RLS and tests (`supabase`). Execution held until the user gives a go-ahead.
- [ ] TASK-0051 — Generic category parser and per-record JSON embedding, pure functions (`apps/api`)
- [ ] TASK-0052 — Start/chunk/complete endpoints, generation check, per-category results (`apps/api`)
- [ ] TASK-0053 — OpenAPI export and `@elumia/api-client` regeneration (`packages/api-client`)
- [ ] TASK-0054 — Chunk plan, quote-aware splitting, filtered unzip, device resume store (`apps/mobile`)
- [ ] TASK-0055 — Chunked upload hook, progress, cancel, resume and result in the import screen (`apps/mobile`)
- [ ] TASK-0056 — Full-export import verification, final measurement in the addendum (`docs`)
- [ ] TASK-0057 — EGM `README.md` contracts and `docs/INDEX.md` sync (`docs`)

## Definition of Ready Checklist

- [x] Product scope approved in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.7).
- [x] Testable acceptance criteria and explicit *Out of Scope* defined.
- [x] `US-0014` `Done`.
- [x] US-0019 technical design addendum approved.
- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
