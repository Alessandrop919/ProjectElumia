# ProjectElumia US-0014 Technical Design: Samsung Health Export Import & External Activities

> **Note (Partially Superseded):** The look and layout of the `Integrations` and consent screens are replaced by [US-0034](../../requirements/user-stories/US-0034-first-light-profile-integrations.md). Data, rules, routes, and endpoints are unchanged. `ConfirmModal` in Section 4.2 is now the First Light `Dialog`. The consent text is versioned by [US-0037](../../requirements/user-stories/US-0037-health-consent-versioning.md).

- **Author:** Alessandro Petrini
- **Status:** Approved
- **Date:** 2026-12-17
- **Related Story:** [US-0014: Samsung Health Export Import & External Activities](../../requirements/user-stories/US-0014-samsung-health-export-import.md)
- **Related Specs & ADRs:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.7), [ADR-0003](../../architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md) (`Accepted`), [US-0004 design](us-0004-workouts-core.md) (`Approved`), [US-0005 design](us-0005-workout-templates.md) (`Approved`), [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

---

## Overview

`US-0014` delivers the smallest end-to-end slice of Section 3.7: recorded consent, the private Health Data Archive, the import of the workout sessions CSV from the Samsung Health export, and read-only External Activities in the `Workouts` history. It applies the rules of ADR-0003.

The design adds four tables, six API operations, an `Integrations` screen with consent and import, and External Activities in History. It adds three approved mobile dependencies: `expo-document-picker`, `fflate`, and `expo-file-system` (decision `P1`). It adds no infrastructure.

## The Problem

1. **The export is large, the needed file is small.** The verification export is a 63 MB ZIP with 31,240 entries (459 MB uncompressed). The workout sessions CSV is one 283 KB entry (58 KB compressed) holding 543 sessions since January 2025.
2. **The CSV is not plain.** Line 1 is metadata (`com.samsung.shealth.exercise,<version>,<number>`), line 2 is the header. Most of the 75 columns carry the prefix `com.samsung.health.exercise.`, and their set changes between Samsung Health versions.
3. **The type codes are numeric.** Observed codes are `0`, `1001`, `1002`, `10007`, `14001`, and `15002`; the full Samsung list has about 100 codes.
4. **History is paged with `limit`/`offset`** over `app.workout_sessions` only. External Activities must appear in the same order without changing `listWorkouts`, the summary, streak, or personal records.

## Goals

- Satisfy `AC-1` to `AC-17` of `US-0014`.
- Resolve the five open points of the story (decisions `D1` to `D5`).
- Enforce ownership and consent in PostgreSQL as well as in the API.

## Non-Goals

Everything listed as *Out of Scope* in the story, including the per-record JSON files under `jsons/` (`US-0019`) and Health Connect (`US-0018`).

## Decisions

Approved by the user on 2026-12-17. `D1` to `D5` resolve the open points of the story; `P1` and `P2` are human gates.

| # | Question | Decision | Reason and consequence |
| :--- | :--- | :--- | :--- |
| **D1** | Normalized activity types and code mapping (story open point) | 13 types and the mapping in Section 2.5 | Close to Health Connect session types, so `US-0018` maps onto the same list. Unknown codes and code `0` map to `other`. |
| **D2** | Upload size limit and time budget (story open point) | CSV body at most **5 MiB** and **20,000** data rows; server time budget **10 s** at p95 | 5 MiB is about 18 times the verification file. Measured in the verification plan. |
| **D3** | View or derived table for External Activities (story open point) | **Derived table** `app.external_activities`, written in the same transaction as the archive row | Typed, constrained columns and a plain index for History; a malformed payload value can never break a read, as a casting view could. Deleted by cascade. |
| **D4** | How History merges and pages both kinds (story open point) | New endpoint `listActivityHistory` with the same `limit`/`offset` contract, merging in SQL | `listWorkouts` stays unchanged (`AC-17`). The client keeps one paged list. |
| **D5** | How the app reads the ZIP bytes (story open point) | Web: `File.arrayBuffer()` from the picker asset. Android: `expo-file-system` `File(uri).bytes()`, then delete the cached copy | See `P1`. `fflate` inflates only the matching entry. |
| **P1** | Approve `expo-file-system` for `apps/mobile` | **Approved**, installed with `npx expo install expo-file-system` | `expo-document-picker` copies the picked ZIP into the app cache on Android. Without `expo-file-system` the app can read it through `fetch(uri)`, but cannot delete the 63 MB copy of the user's health export, which stays until the system clears the cache. The package is already a transitive dependency of `expo`; installing it with `npx expo install` pins it explicitly. If rejected, the fallback is `fetch(uri).arrayBuffer()`, verified on an Android development build, and the cached copy is accepted as a `shortcut:` with its limit stated in code. |
| **P2** | Schema and RLS changes (Section 1) | **Approved as specified** | Satisfies the human gate in [AGENTS.md](../../../AGENTS.md) for the changes in Section 1 only. |

## Critical User Journeys

| CUJ | Given | When | Then |
| :--- | :--- | :--- | :--- |
| **1. Consent** | A signed-in user without consent | They open `Profile` → `Integrations` → `Import` | The consent screen appears; after `Accept`, the file picker opens and consent is not asked again. |
| **2. Import** | A user with consent on Web or Android | They pick the export ZIP | Only the workout sessions CSV is sent; the result shows added, updated, unchanged, and skipped counts. |
| **3. Re-import** | Records already imported | They import a newer export | No duplicates; changed sessions are updated. |
| **4. History** | Imported sessions | They open `Workouts` → `History` | External Activities appear in date order with a Samsung Health badge; tapping one opens a read-only detail. |
| **5. Delete** | Imported data | They select `Delete imported data` and confirm | Archive and External Activities are gone; consent and Elumia workouts remain. |

---

## System Data Flow

```mermaid
sequenceDiagram
    participant U as User
    participant M as App (Web / Android)
    participant A as FastAPI
    participant D as PostgreSQL (RLS)
    U->>M: Pick export ZIP
    Note over M: Read bytes, inflate only<br/>com.samsung.shealth.exercise.<digits>.csv
    M->>A: POST /v1/health/samsung-health/exercise-imports (text/csv)
    A->>D: Check consent (403 if missing)
    Note over A: Stream body (cap 5 MiB), parse, validate,<br/>filter source, project rows
    A->>D: Upsert app.health_records, upsert app.external_activities,<br/>upsert app.health_data_imports (one transaction)
    A-->>M: 200 counts
    M->>A: GET /v1/activity-history
    A->>D: UNION of workout_sessions and external_activities, ordered, paged
    A-->>M: Mixed items
```

---

## 1. Database Layer (`supabase/`)

One additive, passwordless migration: `supabase/migrations/20261217000001_create_health_data_archive.sql`. If a later migration is merged first, use the next free timestamp. Every constraint is named, as in `US-0004`.

### 1.1 `app.health_data_consents`

| Column | Type | Rules |
| :--- | :--- | :--- |
| `user_id` | `UUID` | Primary key, `REFERENCES auth.users(id) ON DELETE CASCADE` |
| `consented_at` | `TIMESTAMPTZ NOT NULL` | `DEFAULT now()` |

Inserted once, never updated (ADR-0003, Decision 4).

### 1.2 `app.health_records`

```sql
CREATE TABLE app.health_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    source TEXT NOT NULL CHECK (source = 'samsung_health'),
    channel TEXT NOT NULL CHECK (channel = 'export'),
    data_type TEXT NOT NULL CHECK (char_length(data_type) BETWEEN 1 AND 128),
    source_record_id TEXT NOT NULL CHECK (char_length(source_record_id) BETWEEN 1 AND 128),
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ,
    utc_offset_minutes SMALLINT CHECK (utc_offset_minutes BETWEEN -840 AND 840),
    payload JSONB NOT NULL CHECK (jsonb_typeof(payload -> 'row') = 'object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT health_records_id_owner_uq UNIQUE (id, user_id),
    CONSTRAINT health_records_source_key_uq
        UNIQUE (user_id, source, channel, data_type, source_record_id),
    CONSTRAINT health_records_time_order_check CHECK (end_at IS NULL OR end_at >= start_at)
);
```

- `BEFORE UPDATE` trigger using the existing `app.set_updated_at()`.
- `data_type` is field 1 of the CSV metadata line; workout sessions store `com.samsung.shealth.exercise` (ADR-0003, Decision 1).
- `payload` is the envelope of ADR-0003: `{"row": {...}, "format_version": "<field 2 of the metadata line>"}`. `US-0019` adds `files`.
- `end_at` is nullable for `US-0019` categories without an end time; workout sessions always set it.
- `utc_offset_minutes` is nullable for sources without an offset (ADR-0003, Decision 1); the import always sets it.
- The unique key covers reads by owner and the upsert. `AC-7` matches on source, data type, and `datauuid`; `channel` is part of the key so that a Health Connect identifier can never collide with an export one (ADR-0003, Decision 2).
- `channel` allows only `export`; `US-0018` widens the `CHECK`.

### 1.3 `app.external_activities`

```sql
CREATE TABLE app.external_activities (
    record_id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    channel TEXT NOT NULL CHECK (channel = 'export'),
    activity_type TEXT NOT NULL CHECK (activity_type IN (
        'walking', 'running', 'cycling', 'hiking', 'swimming',
        'strength_training', 'circuit_training', 'elliptical', 'rowing',
        'stair_stepper', 'yoga', 'pilates', 'other')),
    source_type_code INTEGER NOT NULL CHECK (source_type_code BETWEEN 0 AND 99999),
    start_at TIMESTAMPTZ NOT NULL,
    end_at TIMESTAMPTZ NOT NULL,
    utc_offset_minutes SMALLINT NOT NULL CHECK (utc_offset_minutes BETWEEN -840 AND 840),
    duration_seconds INTEGER CHECK (duration_seconds BETWEEN 0 AND 604800),
    distance_km NUMERIC(8, 3) CHECK (distance_km >= 0 AND distance_km <= 10000),
    calories_kcal NUMERIC(7, 1) CHECK (calories_kcal >= 0 AND calories_kcal <= 100000),
    heart_rate_avg SMALLINT CHECK (heart_rate_avg BETWEEN 20 AND 250),
    heart_rate_min SMALLINT CHECK (heart_rate_min BETWEEN 20 AND 250),
    heart_rate_max SMALLINT CHECK (heart_rate_max BETWEEN 20 AND 250),

    CONSTRAINT external_activities_record_owner_fk
        FOREIGN KEY (record_id, user_id)
        REFERENCES app.health_records (id, user_id) ON DELETE CASCADE,
    CONSTRAINT external_activities_time_order_check CHECK (end_at >= start_at)
);

CREATE INDEX external_activities_user_start_idx
    ON app.external_activities (user_id, start_at DESC, record_id DESC);
```

- The composite foreign key prevents a projection from pointing at another user's archive row, because foreign key checks bypass RLS (same pattern as `US-0005` Section 1.3).
- `channel` is copied from the archive row so that `source_type_code` can be read as a Samsung code (`export`) or, after `US-0018`, a Health Connect code. `US-0018` widens the `CHECK` and decides whether `utc_offset_minutes` becomes nullable here.
- Distance is stored in kilometres, as `app.workout_sets` does; the client converts with `profiles.unit_system`.
- Columns are copies derived from `payload` (ADR-0003, Decision 1). Values the projection cannot parse are stored as `NULL` (`AC-9`).

### 1.4 `app.health_data_imports`

| Column | Type | Rules |
| :--- | :--- | :--- |
| `user_id` | `UUID NOT NULL` | `REFERENCES auth.users(id) ON DELETE CASCADE` |
| `channel` | `TEXT NOT NULL` | `CHECK (channel = 'export')`; widened by `US-0018` |
| `last_completed_at` | `TIMESTAMPTZ NOT NULL` | Time of the last successful import |

Primary key `(user_id, channel)`. `US-0018` adds its sync status columns here.

### 1.5 RLS and privileges

All four tables: `REVOKE ALL` from `PUBLIC`, `anon`, `authenticated`, and `elumia_api`; then `ENABLE` and `FORCE ROW LEVEL SECURITY`. Owner condition: `user_id = (SELECT auth.uid())`.

| Table | Grants to `authenticated` | Policies |
| :--- | :--- | :--- |
| `app.health_data_consents` | `SELECT, INSERT` | Owner in `USING` and `WITH CHECK` |
| `app.health_records` | `SELECT, INSERT, UPDATE, DELETE` | Owner for all commands. `INSERT` and `UPDATE` `WITH CHECK` also require `EXISTS (SELECT 1 FROM app.health_data_consents c WHERE c.user_id = (SELECT auth.uid()))` |
| `app.external_activities` | `SELECT, INSERT, UPDATE, DELETE` | Owner for all commands |
| `app.health_data_imports` | `SELECT, INSERT, UPDATE, DELETE` | Owner for all commands |

- `authenticated` holds `UPDATE` and `DELETE` because the import and delete-all run under it. Users have no edit path because the `app` schema is not exposed through PostgREST (ADR-0001) and the API offers only import and delete-all (`AC-15`).
- `app.health_data_consents` has no `UPDATE` or `DELETE` grant; account deletion removes the row through the cascade, which runs as the table owner.

### 1.6 Account deletion

Every table references `auth.users(id) ON DELETE CASCADE`; `app.external_activities` also cascades from `app.health_records`. No trigger or function changes.

### 1.7 Rollout and rollback

- **Rollout:** migration, then API, then client. Existing endpoints are unaffected.
- **Rollback:** drop `app.external_activities`, `app.health_records`, `app.health_data_imports`, and `app.health_data_consents`, in that order. This permanently deletes imported health data and consent; workouts are unaffected.

---

## 2. Backend API (`apps/api/`)

### 2.1 Endpoints

New routers `routers/health.py` and `routers/activity_history.py`, schemas `schemas/health.py`, and a pure parser module `health/samsung_exercise_csv.py`. All use the existing authentication, error envelope, and transaction dependency.

| Method and path | `operation_id` | Success | Specific errors |
| :--- | :--- | :--- | :--- |
| `GET /v1/health/integrations/samsung-health` | `getSamsungHealthIntegration` | `200` | — |
| `PUT /v1/health/consent` | `acceptHealthConsent` | `200` | — |
| `POST /v1/health/samsung-health/exercise-imports` | `importSamsungHealthExercises` | `200` | `403`, `422` |
| `DELETE /v1/health/data` | `deleteHealthData` | `204` | — |
| `GET /v1/external-activities/{record_id}` | `getExternalActivity` | `200` | `404` |
| `GET /v1/activity-history` | `listActivityHistory` | `200` | `422` |

- `acceptHealthConsent` is idempotent: `INSERT ... ON CONFLICT DO NOTHING`, then returns the stored `consented_at`, so the first acceptance time is kept (`AC-2`).
- `getSamsungHealthIntegration` returns `consented_at` (nullable), `last_import_at` (nullable), and `external_activity_count` (`AC-3`).
- `deleteHealthData` deletes the caller's `app.health_records` (projections cascade) and `app.health_data_imports` rows in one transaction, and keeps consent (`AC-14`).

### 2.2 Import request

- Body: the raw CSV bytes, `Content-Type: text/csv`, declared through `openapi_extra` as a `string` request body so the generated client accepts the CSV text. No `multipart/form-data`: it would spool health data to a temporary file on disk and needs another dependency.
- The handler does not declare `AuthenticatedDb`, which would hold a pooled connection and an open transaction during a slow upload. It authenticates, then reads the body with `request.stream()`, aborting with `422 validation_error` (`reason: too_large`) once it exceeds 5 MiB (`D2`); `Content-Length` above the cap is rejected before reading. Only then does it open the RLS transaction with the same pool and helper that `AuthenticatedDb` uses.
- Inside the transaction it checks consent first and returns `403 health_consent_required` before parsing or writing. The app checks consent before uploading, so this path only costs one wasted upload for an outdated client.
- The body must decode as UTF-8 (a leading BOM is removed).
- The body, rows, and values are never logged. Error `details` carry only line numbers, column names, and reason codes.
- Database errors raised by the writes are caught and re-raised as a generic `500` `ApiError` without the original exception chained (`raise ... from None`), so no `Failing row contains (...)` text reaches the log or the response (ADR-0003, Decision 6).

### 2.3 Parsing and validation (`AC-5`, `AC-6`)

The parser is a pure function `parse_exercise_csv(text) -> ParseResult` with no I/O.

**File-level checks** — any failure returns `422 validation_error` and writes nothing:

1. Line 1, parsed as CSV, has at least 3 fields; field 1 equals `com.samsung.shealth.exercise`, fields 2 and 3 are integers. Their values are not pinned, so a new Samsung version still imports.
2. Line 2 is the header. Required columns (with the `com.samsung.health.exercise.` prefix): `datauuid`, `start_time`, `end_time`, `time_offset`, `exercise_type`, `pkg_name`. Unknown columns are allowed and kept in the payload. A trailing empty header cell is ignored. Duplicate header names fail.
3. At most 20,000 data rows (`D2`).

**Row-level checks** — a failing row is skipped and counted, never written:

| Reason code | Rule |
| :--- | :--- |
| `invalid_row` | Cell count differs from the header (a single trailing empty cell is tolerated) |
| `invalid_id` | `datauuid` empty, longer than 128 characters, or duplicated earlier in the same file |
| `invalid_time` | `start_time` or `end_time` not parseable as `YYYY-MM-DD HH:MM:SS[.fff]`, or `end_time` before `start_time` |
| `invalid_offset` | `time_offset` not matching `^UTC[+-]\d{4}$`, or outside ±14:00 |
| `other_source` | `pkg_name` is not `com.sec.android.app.shealth` (`AC-6`) |

- `start_time` and `end_time` are read as UTC, and `time_offset` gives the local offset (`AC-10`). This matches Samsung's export documentation and the observed `UTC+0100` offsets; the first parser task confirms it against the real export (Section 6).
- `exercise_type` that is empty, not an integer, or outside `0`–`99999` is not a skip reason: the row is kept with `source_type_code` `0` and `activity_type` `other`.

**Payload:** `{"row": {...}, "format_version": "..."}`, where `row` maps each header name to its raw cell string, omitting empty cells (ADR-0003, Decision 1).

### 2.4 Projection (`AC-9`)

`project_exercise(row) -> ExternalActivityValues`, pure and unit-tested. A value that is missing, not a finite number, or outside the column range becomes `NULL`.

| Field | Source column (prefix `com.samsung.health.exercise.`) | Conversion |
| :--- | :--- | :--- |
| `activity_type`, `source_type_code` | `exercise_type` | Section 2.5 |
| `start_at`, `end_at`, `utc_offset_minutes` | `start_time`, `end_time`, `time_offset` | As in Section 2.3 |
| `duration_seconds` | `duration` (milliseconds) | `round(ms / 1000)`; if missing, `end_at - start_at` |
| `distance_km` | `distance` (metres) | `/ 1000`, 3 decimals; `0` is kept as `0` |
| `calories_kcal` | `calorie` | 1 decimal |
| `heart_rate_avg`, `heart_rate_min`, `heart_rate_max` | `mean_heart_rate`, `min_heart_rate`, `max_heart_rate` | Rounded integers; `0` becomes `NULL` (no sensor reading) |

### 2.5 Normalized activity types (`D1`)

Source: Samsung's [predefined exercise type list](https://developer.samsung.com/health/android/data/api-reference/EXERCISE_TYPE.html). Implemented as a constant dictionary in the parser module; the database `CHECK` lists the same 13 values.

| Elumia type | Samsung codes |
| :--- | :--- |
| `walking` | `1001` |
| `running` | `1002`, `15005` (treadmill) |
| `cycling` | `11007`, `13004` (mountain biking), `15003` (exercise bike) |
| `hiking` | `13001`, `13003` (backpacking) |
| `swimming` | `14001` |
| `strength_training` | `15002` (weight machine), `10004`–`10006`, `10011`–`10024`, `10026`, `10027` |
| `circuit_training` | `10007` |
| `elliptical` | `15006` |
| `rowing` | `14010`, `15004` |
| `stair_stepper` | `15001` |
| `yoga` | `9002` |
| `pilates` | `9001` |
| `other` | `0` (custom type) and every other code |

The mobile client shows a label per type; for `other` it shows `Other activity`. A later mapping change applies to new imports; a re-projection from the archive is a separate task if needed.

### 2.6 Import write (`AC-7`, `AC-8`)

In one transaction, after parsing:

1. Upsert archive rows in batches of 500 with one `INSERT ... SELECT FROM unnest(...)` per batch:
   `ON CONFLICT ON CONSTRAINT health_records_source_key_uq DO UPDATE SET start_at, end_at, utc_offset_minutes, payload = app.health_records.payload || jsonb_build_object('row', EXCLUDED.payload -> 'row', 'format_version', EXCLUDED.payload -> 'format_version') WHERE app.health_records.payload -> 'row' IS DISTINCT FROM EXCLUDED.payload -> 'row' AND (EXCLUDED.payload #>> '{row,com.samsung.health.exercise.update_time}' IS NULL OR app.health_records.payload #>> '{row,com.samsung.health.exercise.update_time}' IS NULL OR EXCLUDED.payload #>> '{row,com.samsung.health.exercise.update_time}' >= app.health_records.payload #>> '{row,com.samsung.health.exercise.update_time}') RETURNING id, source_record_id, (xmax = 0) AS inserted`.
   Returned rows with `inserted` count as added, the others as updated; keys not returned are unchanged. The merge keeps `files` added by `US-0019`. The `update_time` guard leaves a row untouched when the incoming copy is older, so importing an older export never downgrades data; the comparison is on the fixed-width `YYYY-MM-DD HH:MM:SS.fff` text, which the parser task confirms.
2. Upsert the projections of added and updated rows into `app.external_activities` on `record_id`.
3. Upsert `app.health_data_imports` (`channel = 'export'`, `last_completed_at = now()`).

Response `200`:

```json
{ "added": 0, "updated": 0, "unchanged": 0,
  "skipped": { "invalid_row": 0, "invalid_id": 0, "invalid_time": 0, "invalid_offset": 0, "other_source": 0 } }
```

- The whole file is one transaction: a failure writes nothing from this request, keeps everything committed by earlier imports, and is safe to retry because the upsert is idempotent (`AC-8`).
- The overlap rule of ADR-0003 has no effect until `US-0018` adds `health_connect` rows; this endpoint gains the boundary check then.

### 2.7 External Activity responses

`ExternalActivityResponse`: `record_id`, `source` (`samsung_health`), `channel`, `activity_type`, `source_type_code`, `start_at`, `end_at`, `utc_offset_minutes`, `duration_seconds`, `distance_km`, `calories_kcal`, `heart_rate_avg`, `heart_rate_min`, `heart_rate_max`. Nullable fields stay `null` (`AC-9`). The payload is not returned.

### 2.8 Activity history (`D4`, `AC-11`)

`GET /v1/activity-history?session_type=all&limit=20&offset=0` has the same parameters, limits, and envelope (`items`, `total`, `limit`, `offset`, `has_more`) as `listWorkouts`. Each item is a discriminated union on `kind`:

- `kind: "workout"` with `workout: WorkoutSessionSummaryResponse`, built by the existing hydration code, which is extracted from `list_workouts` into a shared helper without behavior change.
- `kind: "external_activity"` with `external_activity: ExternalActivityResponse`.

Query: a `UNION ALL` of `(kind, id, occurred_at)` from `app.workout_sessions` (`performed_at`) and `app.external_activities` (`start_at`), ordered by `occurred_at DESC, id DESC`, with `LIMIT`/`OFFSET` and a total count; then each kind is hydrated in one query. The order matches the existing and new `(user_id, time DESC, id DESC)` indexes, so PostgreSQL can merge both sides without sorting the whole union; UUIDs make the tie-break deterministic across kinds.

- External Activities have no modality, so they are included only for `session_type=all`; the `strength`, `cardio`, and `hybrid` filters return Elumia sessions only.
- `listWorkouts` and `getWorkoutSummary` are unchanged, so the summary, streak, and personal records ignore External Activities (`AC-13`).

---

## 3. Shared Client (`packages/api-client/`)

Re-export the OpenAPI spec and regenerate `@elumia/api-client` per [packages/api-client/README.md](../../../packages/api-client/README.md). The import operation must send the raw CSV text as `text/csv`. The generator may serialize a `string` body as JSON (quoted, with escaped newlines), which the parser would reject. A mobile test asserts the exact request body and header; if needed, the call passes a pass-through `bodySerializer` and the header explicitly.

---

## 4. Mobile and Web Client (`apps/mobile/`)

### 4.1 Routes

| Route | Screen |
| :--- | :--- |
| `(app)/profile/integrations` | `Integrations`: Samsung Health entry, `Import`, `Delete imported data` |
| `(app)/profile/integrations/consent` | Consent screen |
| `(app)/workouts/external/[id]` | Read-only External Activity detail |

The exact nesting follows the existing `Profile` and `Workouts` stacks; `profile.tsx` gains an `Integrations` row.

### 4.2 Integrations and consent (`AC-1` to `AC-3`, `AC-14`, `AC-16`)

- Loads `getSamsungHealthIntegration` with loading, empty (`No data imported yet`), and retryable error states.
- `Import` is shown on Web and Android only; on iOS a note says the import runs on Android or Web. Without consent, `Import` opens the consent screen first.
- The consent screen states what is stored (workout sessions from the Samsung Health export, kept in the private archive with their original data) and how to delete it (`Delete imported data`). `Accept` calls `acceptHealthConsent`; `Cancel` returns without change.
- `Delete imported data` uses the existing `ConfirmModal`, calls `deleteHealthData`, and refreshes the entry.

### 4.3 Import (`AC-4`, `AC-8`)

1. `application/octet-stream` is accepted because some Android providers report ZIP files with it; the entry match in step 4 rejects wrong files. `DocumentPicker.getDocumentAsync({ type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'], copyToCacheDirectory: true, multiple: false })`.
2. Reject on the device, with a message and no request, if the asset is larger than **300 MiB** (`shortcut: whole-ZIP read into memory, limit 300 MiB; upgrade trigger: real exports approach the limit or Android runs out of memory — then read the central directory with ranged file reads`).
3. Read the bytes (`D5`): on Web `asset.file.arrayBuffer()`; on Android `new File(asset.uri).bytes()`, then delete the cached copy in a `finally` block (`P1`).
4. `unzipSync(bytes, { filter: (f) => MATCH.test(f.name) })` from `fflate`, where `MATCH = /(^|\/)com\.samsung\.shealth\.exercise\.\d+\.csv$/`. The filter keeps the inflation to the one entry. Zero or more than one match is rejected on the device with a clear message, and nothing is sent.
5. Decode with `strFromU8` and call `importSamsungHealthExercises`. If the decoded CSV exceeds 5 MiB, reject on the device.
6. Show the result counts; on failure, keep the screen with `Retry`.

The picked file, its bytes, and the CSV are never logged or persisted by the app.

### 4.4 History and detail (`AC-10` to `AC-12`)

- `HistoryPanel` switches from `listWorkouts` to `listActivityHistory` with the same filter and paging. Workout items render as today.
- External Activity items show the localized activity type label, the Samsung Health source badge, start time, duration, and distance converted with the existing `units.ts` helpers per `profiles.unit_system`.
- Times are formatted at the record's own offset: `start_at + utc_offset_minutes`, formatted as UTC, without the profile timezone (`AC-10`). A small pure helper is unit-tested.
- The detail screen shows every projected value with `—` for `null`, and has no edit, duplicate, save-as-template, or delete action (`AC-12`).

---

## 5. Alternatives Considered

| Alternative | Why not |
| :--- | :--- |
| A database view projecting `payload` with SQL casts | A malformed value would make the cast fail and break the whole History read; the mapping would be duplicated in SQL. |
| Client-side merge of `listWorkouts` and a separate External Activities list | Merging two offset-paged lists on the client is error-prone and changes `HistoryPanel` paging logic. |
| Changing `listWorkouts` to return both kinds | Breaks the existing contract and the `AC-17` regression guarantee. |
| `multipart/form-data` upload | Spools health data to disk in a temporary file and adds a dependency. |
| Uploading the whole ZIP | 63 MB per import, most of it unused by this story; forbidden storage of the original file becomes harder to guarantee. |
| Batch commits during the import | Partial imports for a 283 KB file add complexity without benefit; the idempotent upsert makes retry safe. |

## 6. Verification Plan

| Area | Checks |
| :--- | :--- |
| `supabase/` | RLS integration tests per table: owner access, cross-user denial (`AC-15`), consent required for `health_records` insert and update, composite foreign key rejects another user's record, account deletion cascades, no `UPDATE`/`DELETE` on consents. |
| `apps/api/` | Parser unit tests: metadata and header failures, every skip reason, trailing empty cell, BOM, unknown columns kept, payload omits empty cells, duplicate `datauuid`. Projection tests for every mapping row, unit conversion, `NULL` cases. Endpoint tests: `403` without consent, no DB connection held while the body is read, a forced constraint violation leaves no cell value in the log or the response, out-of-range type codes map to `other`, an older export leaves newer rows unchanged, re-import keeps an existing `files` key, `422` over 5 MiB and over 20,000 rows, added/updated/unchanged counts on re-import, delete keeps consent and workouts, history ordering across kinds and paging boundaries, summary and personal records unchanged with imported data, error bodies contain no cell values. |
| Performance | A synthetic CSV of 20,000 valid rows imports within 10 s locally; the measured time is recorded here. |
| Real export | Once, locally and outside the repository, import the verification export's workout sessions CSV into a local Supabase and record only counts and the observed time formats in this document. No data from the export is committed or quoted. |
| `packages/api-client/` | `export_openapi.py --check` clean; package builds. |
| `apps/mobile/` | Typecheck, lint, Jest: ZIP matching (including the `weather` sibling and nested folder), too-large and no-match rejections, consent gating, History mixed rendering, offset time formatting, read-only detail. Manual: import on Web and on an Android development build. |

## 7. Delivery Order

1. Migration and RLS tests (`supabase`).
2. Parser and projection (`apps/api`).
3. Consent, integration status, import, and delete endpoints (`apps/api`).
4. External Activity detail and `listActivityHistory` (`apps/api`).
5. OpenAPI and client regeneration (`packages/api-client`).
6. Dependencies, consent, and `Integrations` screens (`apps/mobile`).
7. ZIP selection, extraction, upload, and result (`apps/mobile`).
8. History and detail (`apps/mobile`).
9. `README.md` contracts and `docs/INDEX.md` sync (`docs`).
