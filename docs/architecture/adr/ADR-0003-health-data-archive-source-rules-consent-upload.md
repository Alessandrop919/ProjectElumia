# ADR-0003: Per-User Health Data Archive, Source and Overlap Rules, Consent, and Client-Driven Upload Without a Worker

- **ID:** `ADR-0003`
- **Status:** `Accepted` <!-- Proposed | Accepted | Deprecated | Superseded by ADR-XXXX -->
- **Date:** `2026-12-17`
- **Author / Proposer:** `Architecture / Design Author (with Alessandro Petrini)`
- **Human Decision-Maker:** `Alessandro Petrini`
- **Related Documents:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.7), [US-0014](../../requirements/user-stories/US-0014-samsung-health-export-import.md), [US-0019](../../requirements/user-stories/US-0019-full-health-data-archive.md), [US-0018](../../requirements/user-stories/US-0018-health-connect-sync.md), [US-0014 technical design](../../designs/features/us-0014-samsung-health-export-import.md), [ADR-0001](ADR-0001-auth-jwks-psycopg-rls.md), [ADR-0002](ADR-0002-session-persistence-web-client-contract.md)

## Context and Problem Statement

Section 3.7 of the product brief approves importing Samsung Health data through two read-only channels: the personal-data export ZIP (`US-0014`, `US-0019`) and Android Health Connect (`US-0018`). The three stories share decisions that no single story should make alone:

1. **Storage model.** The export holds 48 category CSV files plus about 31,000 per-record JSON files (459 MB uncompressed in the export used for verification). Column sets differ per category and change between Samsung Health versions: the workout sessions CSV alone has 75 columns, most of them undocumented. Typed tables per category would need a migration for every category and every format change.
2. **Source and overlap.** The same workout can reach Elumia twice: from the export and from Health Connect. Health Connect also holds data written by other apps, which the brief excludes.
3. **Consent.** Health data is sensitive personal data. The brief requires explicit, recorded, one-time consent before the first import or sync.
4. **Transport.** [AGENTS.md](../../../AGENTS.md) excludes dedicated asynchronous workers and Redis, and brief Section 4 excludes storing the original export file (no Supabase Storage). The upload of a 63 MB ZIP must therefore fit the existing synchronous FastAPI request model.

## Constraints and Decision Drivers

- **Stack & boundary alignment:** FastAPI, Supabase PostgreSQL, and the `app` schema behind the `authenticated` role with `FORCE ROW LEVEL SECURITY` per ADR-0001. No new infrastructure component.
- **Lossless archive:** the brief requires the complete original payload of each record, so that later stories (`US-0015` to `US-0017`) can use fields that are not projected today.
- **Idempotency:** re-importing the same or a newer export must merge on Samsung's record identifier (`datauuid`) without duplicates.
- **Privacy:** health data is never logged, never placed in URLs, never sent anywhere other than the Elumia API, and the original export file is never stored.
- **Supabase free plan:** the archive must stay small enough for the free database quota; `US-0019` measures it.
- **Cost of change:** one generic shape must serve every export category and Health Connect, so `US-0019` and `US-0018` add parsers, not tables.

## Considered Options

### Option A: Generic per-user archive with a JSONB payload, plus a derived typed projection for External Activities (Selected)

- **Description:** One table holds one row per source record: owner, source, channel, data type, start and end time, original UTC offset, source record identifier, and the complete original record as a JSONB object. Workout sessions are also projected, in the same transaction, into a typed External Activities table that references the archive row and is deleted with it. The client opens the ZIP on the device and sends only the files a story needs; the API parses them synchronously and never stores the file.
- **Pros:** No migration per category or format change. Typed, constrained columns where the product reads them (history, detail). Idempotent upsert on one unique key. Deletion of all health data is one statement that cascades. No new infrastructure.
- **Cons:** Projection logic must stay consistent with the archive; payload fields are untyped until projected; JSONB storage is larger than typed columns.

### Option B: Typed tables per category

- **Description:** One table per Samsung category with typed columns (`exercise`, `heart_rate`, `sleep`, and so on).
- **Pros:** Strong typing and compact storage for every field.
- **Cons:** About 40 tables for `US-0019`, a migration whenever Samsung adds or renames a column, and the brief's "complete original payload" is lost for columns not modelled. Every category needs RLS policies and tests.

### Option C: Upload the whole ZIP to Supabase Storage and process it in a background worker

- **Description:** The client uploads the ZIP; a worker unpacks and imports it asynchronously.
- **Pros:** Handles any export size; the client stays thin; progress is server-driven.
- **Cons:** Introduces a dedicated worker, excluded by [AGENTS.md](../../../AGENTS.md), and Storage for the export, excluded by brief Section 4. Stores the original file, which the brief forbids. Requires a separate ADR and operational cost.

### Option D: Store only External Activities, no raw archive

- **Description:** Parse workout sessions into a typed table and discard everything else.
- **Pros:** Smallest schema and storage.
- **Cons:** Contradicts the approved Health Data Archive. Later stories would need users to re-import, and fields not projected today would be lost.

## Decision

Adopt **Option A**, with the following rules binding on `US-0014`, `US-0019`, and `US-0018`.

*(Approved and transitioned to `Accepted` by Alessandro Petrini on `2026-12-17` per [AGENTS.md](../../../AGENTS.md).)*

### 1. Health Data Archive

- One row per source record in `app.health_records`, keyed uniquely by `(user_id, source, channel, data_type, source_record_id)`.
- `data_type` is the original category name. For the export it is field 1 of the CSV metadata line (for example `com.samsung.shealth.exercise`), for every category. `US-0018` defines how Health Connect types relate to it.
- `payload` is a JSONB envelope holding the complete original record:
  - `row`: for a CSV row, an object whose keys are the CSV header names and whose values are the raw cell strings. Empty cells are omitted, so every non-empty cell is kept; column order is not.
  - `format_version`: field 2 of the CSV metadata line, for later re-projection.
  - `files`: added by `US-0019`, an object keyed by the per-record file's field name holding its parsed JSON content, such as the heart rate samples of a workout. Samples are never stored as one row per sample.
  Health Connect records (`US-0018`) use the same envelope with `row` holding the record's fields.
- Times are stored in UTC (`start_at`, `end_at`) together with the original UTC offset in minutes. The offset is nullable only for sources that provide none: export rows carry it when their category has a `time_offset` column (amended 2026-12-17 by the [US-0019 design addendum](../../designs/features/us-0019-full-health-data-archive.md), decision `D3`).
- Re-import is an upsert on the unique key: a new key inserts; an existing key whose `row` differs updates `row`, `format_version`, and the derived columns, and keeps `files`; an identical `row` is left untouched. When the category has a source update time, an incoming row older than the stored one is left untouched, so importing an older export never downgrades data.
- Typed projections are derived tables written only in the same transaction as their archive row, referencing it with `ON DELETE CASCADE`. `app.external_activities` is the first one. A projection never holds data that is not derivable from the archive row.

### 2. Source and channel rules

- **Source:** only records written by Samsung Health are stored. For the export, a row is accepted only if its package column equals `com.sec.android.app.shealth`; rows from other packages are skipped and counted. For Health Connect, only records whose data origin is the same package are sent by the client and accepted by the API. The `source` column has the single allowed value `samsung_health`.
- **Channel:** `channel` records how the row arrived: `export` (`US-0014`, `US-0019`) or `health_connect` (`US-0018`). The `CHECK` constraint allows only the channels of delivered stories; `US-0018` extends it by migration.

### 3. Overlap between channels

- For each data type, Health Connect wins. The **boundary** of a data type is the earliest `start_at` among the user's `health_connect` rows of that type.
- The rule is enforced **at write time**, so reads never deduplicate: an export import skips export rows at or after the boundary, and a Health Connect write deletes the user's export rows of the same type at or after the boundary.
- Workout sessions near the boundary are deduplicated by normalized activity type and start time within two minutes, keeping the Health Connect row.
- Until `US-0018` is delivered no `health_connect` row exists, so the rule has no effect in `US-0014` and `US-0019`. `US-0018` defines the exact matching of Health Connect data types to export data types.

### 4. Consent *(amended 2026-12-26 by [US-0037](../../requirements/user-stories/US-0037-health-consent-versioning.md))*

- The consent text has an integer version. Version 1 named workout sessions only; version 2 covers every archived category of the Samsung Health export.
- `app.health_data_consents` holds one row per user and accepted version, with its acceptance time, inserted once and never updated. Rows are removed only by account deletion; `Delete imported data` keeps them.
- The client sends the version of the text it showed. The API accepts only the current version.
- Every health data write requires an acceptance of the current version or later, checked twice: the API returns `403 health_consent_required` before parsing or writing, and the `INSERT` and `UPDATE` policies of `app.health_records` require that row for `auth.uid()`.
- Reading and deleting stored health data does not depend on the version.
- A change to the text that widens what is stored or how it is used raises the version through an ADR amendment and a migration.

### 5. Client-driven upload without a worker

- The client selects the export ZIP, opens it on the device, and sends only the files the story needs, each in a separate request whose size the story design caps. The API reads and caps the body before taking a database connection, then validates, parses, and writes synchronously within one database transaction, and never persists the uploaded bytes.
- `shortcut: synchronous, client-driven upload capped per request by the story design, with no server-side job state beyond what each story defines; upgrade trigger: a measured import exceeds the request time budget at p95, users report imports failing on mobile networks, or US-0019 cannot fit a full export within its chunk and resume design — then a worker is evaluated in a new ADR.`

### 6. Privacy and deletion

- Request bodies of health data endpoints are never logged. Validation errors report row numbers, column names, and reason codes, never cell values.
- Database errors can carry row values (PostgreSQL reports `Failing row contains (...)`). Health data endpoints catch database errors around their writes and re-raise a generic error without the original exception chained, so neither the response nor the unhandled-exception log contains health data.
- `Delete imported data` deletes all of the caller's `app.health_records` (projections cascade) and import state, and keeps consent and Elumia workouts.
- Every health table references `auth.users(id) ON DELETE CASCADE`, so account deletion (`US-0010`) removes all health data.
- All health tables live in the `app` schema with `ENABLE` and `FORCE ROW LEVEL SECURITY`, owner-only policies, and grants only to `authenticated`, per ADR-0001.

## Consequences

- **Positive:**
  - `US-0019` adds parsers and categories without new tables; `US-0018` adds a channel and a write path.
  - Reads stay simple: History and detail use typed, indexed columns, and the overlap rule never runs at read time.
  - Workout statistics need no change: External Activities live in their own table, so the Weekly Workout Summary, streak, and personal records ignore them by construction.
- **Negative / Trade-offs:**
  - JSONB payloads use more space than typed columns. `US-0019` measures the full archive against the free plan.
  - A change to the projection rules (for example the activity type mapping) affects only new imports until a re-projection from the archive is run; the payload makes that possible without re-import.
  - The import is bounded by one request per file; a large export depends on the client and the network.
- **Risks and Mitigations:**
  - **Health data in logs:** the unhandled-exception handler logs method, path, scrubbed headers, and the exception with its traceback, so a database error could carry row values. Decision 6 sanitizes those errors; tests force a constraint violation and assert that neither the log nor the response contains a cell value.
  - **Cross-user access:** composite foreign keys `(record_id, user_id)` prevent a projection from referencing another user's archive row even though foreign key checks bypass RLS; RLS integration tests cover every table.
  - **Samsung format change:** the parser validates required columns only and keeps unknown columns in the payload, so new columns do not break imports.

## Repository Impact

- **Code / Packages affected:** `supabase/migrations/`, `apps/api/src/api/` (new routers, schemas, parser), `packages/api-client/`, `apps/mobile/` (consent, `Integrations`, import, History).
- **Data Schema / Auth / Storage:** new tables `app.health_data_consents`, `app.health_records`, `app.external_activities`, `app.health_data_imports` with FORCE RLS, defined in the US-0014 technical design. No Supabase Storage, no Auth change.
- **Security:** owner-only RLS, consent check in API and RLS, request size caps, no logging of health data, cascade on account deletion.
- **Documentation to update:** [docs/INDEX.md](../../INDEX.md), the `README.md` contracts of the impacted areas, and the `US-0019` and `US-0018` design addenda.

## Re-evaluation Triggers

- Any shortcut upgrade trigger in Decision 5 is met.
- The archive measured in `US-0019` exceeds the storage budget set by its design.
- A later story needs to query payload fields at scale (for example heart rate charts in `US-0016`), which may justify a new typed projection or index.
- A second health source beyond Samsung Health is approved in the product brief.
- Samsung Health or Health Connect changes record identifiers so that `datauuid` or the Health Connect record id is no longer stable across exports or syncs.
- Before the first external user: consent withdrawal is reviewed.
