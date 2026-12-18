# ProjectElumia US-0019 Technical Design Addendum: Full Health Data Archive

- **Author:** Alessandro Petrini
- **Status:** Approved
- **Date:** 2026-12-17
- **Related Story:** [US-0019: Full Health Data Archive from the Samsung Health Export](../../requirements/user-stories/US-0019-full-health-data-archive.md)
- **Extends:** [US-0014 technical design](us-0014-samsung-health-export-import.md) (`Approved`). Everything not restated here (tables, RLS, consent, error sanitizing, deletion, client ZIP reading) stays as approved there.
- **Related Specs & ADRs:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.7), [ADR-0003](../../architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md) (`Accepted`)

---

## Overview

`US-0019` archives every non-excluded category of the Samsung Health export, including the per-record JSON files, in the existing `app.health_records`, through a chunked, resumable, client-driven upload. This addendum starts with the storage measurement (`AC-10`), then fixes the category list, the time, identifier, and source rules, the chunk limits, and the upload order.

## Decisions

Approved by the user on 2026-12-17, including the ADR-0003, brief, and story amendments named in the Gate column. `S1` approves the table of Section 6.2 as specified; its migration is written by a later task.

| # | Question | Decision | Gate |
| :--- | :--- | :--- | :--- |
| **D1** | Storage budget (`AC-10`) | Archive tables at most **250 MB** for the verification export (Section 1) | Addendum approval |
| **D2** | Time rules (`AC-1`) | Ordered fallback `start_time` → `day_time` → `create_time` (Section 3.1) | Addendum approval |
| **D3** | Offset for categories without `time_offset` | Store `utc_offset_minutes = NULL`; display T2 calendar days as UTC and T3 instants in the profile timezone (Section 3.1) | **ADR-0003 amendment** (Decision 1 says export rows always carry an offset) and **brief Section 3.7 wording** (records shown in their own local time) |
| **D4** | Identifier for categories without `datauuid` (`AC-1`, `AC-3`) | `row-sha256:<hex>` of the canonical row (Section 3.2) | Addendum approval |
| **D5** | Source rule without a package column (`AC-1`) | Accept the row: the file is Samsung Health's own export (Section 3.3) | Addendum approval |
| **D6** | Rows written by Samsung Health Monitor (`com.samsung.android.shealthmonitor`: ECG, monitor devices) | Skip and count as `other_source`, as ADR-0003 Decision 2 requires today (Section 3.3) | User decision; accepting them needs a brief and ADR-0003 change |
| **D7** | Chunk limits (`AC-4`) | Body at most **5 MiB** and **20,000** CSV rows; server time budget **10 s** at p95 per chunk (Section 4) | Addendum approval |
| **D8** | Upload order (`AC-2`) | Every CSV chunk first, then the JSON file chunks; all files of one record in the same chunk (Section 5) | Addendum approval |
| **S1** | Stop an import after `Delete imported data` on any device (`AC-11`) | New table `app.health_archive_imports` holding the current import generation (Section 6.2) | **Schema change** (explicit approval before any migration) and **story scope change**: the story's *Out of Scope* excludes server-side import job state |

---

## 1. Storage Measurement and Budget (`AC-10`, `D1`)

### 1.1 Method

Run once, locally, on 2026-12-17. No export data left the machine or entered the repository.

1. A script read the verification export ZIP and built, for every archived row, the exact `app.health_records` values this design specifies: the payload envelope with `row`, `format_version`, and the parsed per-record JSON files in `files` (Sections 2 and 3).
2. The rows were loaded with `\copy` into a temporary table created as `LIKE app.health_records INCLUDING ALL` (same columns, checks, unique indexes, and defaults) in the local Supabase database: PostgreSQL 17.12, `default_toast_compression = pglz`, the Supabase default. The temporary table was dropped with the session, and the generated file was deleted.
3. Size: `pg_total_relation_size` of the table after `ANALYZE`.

The measurement uses a fresh bulk load. The real chunked import (Section 5) updates each record once to attach its files, so task 6 of the story repeats the measurement through the API and records it here.

### 1.2 Result

| Measure | Value |
| :--- | :--- |
| Export | 63.4 MB ZIP, 31,240 entries, 459 MB uncompressed (48 CSV files, 25.6 MB; 31,192 JSON files) |
| Archived rows | **102,962** in 38 categories (40 archivable categories minus the 2 skipped by `D6`) |
| Archived JSON files | 31,155 (all parseable); 37 orphan files skipped (Section 2.2) |
| Heap | 101.7 MB |
| TOAST (compressed large payloads) | 62.1 MB |
| Indexes (primary key and two unique keys) | 31.1 MB |
| **Total** | **195.8 MB** (186.7 MiB), including 0.9 MB of free-space and visibility maps and the TOAST index |

`app.external_activities` was not part of the bulk load; locally it held 543 rows. Task 6 measures both tables through the API, below.

**Measurement through the API (task 6, 2026-12-18).** The verification export was imported with a throwaway local driver through the three archive import endpoints, with the chunk plan of `apps/mobile/src/features/health/chunk-plan.ts`, for one local test user (deleted afterwards), on an empty local database (0 rows in both tables before). Sizes are `pg_total_relation_size` after `ANALYZE`, in decimal MB as above.

| Measure | Value |
| :--- | :--- |
| Rows added to `app.health_records` | **102,962** (8 skipped `other_source`) |
| JSON files attached | 31,155 (8 skipped `no_record`; 0 `invalid_json`, 0 `file_too_large`) |
| `app.health_records` total | **213.5 MB** (203.6 MiB): heap 112.5 MB, TOAST with its index 62.9 MB, indexes 38.0 MB |
| `app.external_activities` total | **7.8 MB** (543 rows, created by the import from the exercise rows) |
| **Both tables** | **221.3 MB** (211.0 MiB) |

`app.health_records` is 17.7 MB (9%) larger than the bulk-load estimate of 195.8 MB (record updates to attach files, as Section 1.1 anticipated; components are rounded), and `app.external_activities` adds 7.8 MB. The total of 221.3 MB stays within the 250 MB budget with 28.7 MB of margin. `app.external_activities` held 0 rows before the import, so there were no US-0014 rows to leave unchanged; the 543 rows come from the exercise chunks.

Largest categories by stored payload (compressed, MB): `tracker.heart_rate` 27.0 (30,260 rows), `exercise` 24.0 (543 rows with 1,553 files), `sleep_stage` 18.9 (37,951 rows), `movement` 12.7, `hrv` 8.5, `pedometer_step_count` 8.3, `pedometer_day_summary` 7.9, `oxygen_saturation.raw` 5.2. The rest are under 5 MB each.

Observations:

- Per-row overhead dominates: small rows (under the 2 kB TOAST threshold) are stored uncompressed, so 85,000 short rows of heart rate, sleep stages, steps, and movement make half of the heap.
- Large files compress well: the workout files are 196 MB as JSON and about 24 MB stored.
- Before this measurement (2026-12-17), the local `app.health_records` held 46.5 MB of indexes for 543 rows, and `app.external_activities` 19.3 MB, left by repeated local test runs. Deleting and re-importing in production leaves the same kind of index bloat, which PostgreSQL reuses but does not return.

### 1.3 Budget

- **Budget:** `app.health_records` plus `app.external_activities` at most **250 MB** after importing the verification export, half of the Supabase free plan's 500 MB database quota. The rest covers the schema, Auth, the other app tables (about 32 MB locally today), dead rows left by imports, and growth.
- **Measured:** 221.3 MB through the API (Section 1.2; 195.8 MB in the bulk-load estimate), within budget. The export covers about two years, so one user adds roughly 100 MB a year.
- **Blocked rule:** if the task 6 measurement exceeds 250 MB, the story becomes `Blocked` and the overrun is reported (`AC-10`).
- **Re-evaluation trigger (ADR-0003):** the database exceeds 400 MB. Levers then, each needing approval: `lz4` compression on `payload`, dropping the duplicate `*_internal` workout files (`live_data_internal` alone is 117 MB of JSON in the export), or a paid plan.

---

## 2. Categories (`AC-1`, `AC-3`)

### 2.1 Archived and excluded

The verification export holds 48 category CSV files, each with metadata line `<category>,<format version>,<number>` and a header line, as in `US-0014`. All share format version `7014003`.

**Excluded** (brief Section 3.7), skipped by the client and, if sent, by the server with reason `excluded_category`:

`com.samsung.shealth.badge`, `com.samsung.shealth.preferences`, `com.samsung.shealth.service_preferences`, `com.samsung.shealth.social.service_status`, `com.samsung.shealth.report`, `com.samsung.shealth.food_favorite`, `com.samsung.shealth.food_frequent`, `com.samsung.health.user_profile`.

**Archivable:** every other category, known or not (`AC-3`). The 40 found in the verification export (38 archived, 2 skipped by `D6`), with their time rule (Section 3.1) and whether rows reference JSON files:

| Category (prefix `com.samsung.`) | Rows | Time rule | Files |
| :--- | ---: | :--- | :--- |
| `shealth.exercise` | 543 | T1 | yes (7 kinds) |
| `shealth.exercise.hr_zone`, `.max_heart_rate`, `.weather`, `.periodization_training_program`, `.periodization_training_schedule` | 5, 5, 16, 1, 1 | T1, no end | program and schedule only |
| `shealth.exercise.recovery_heart_rate` | 30 | T1 | yes |
| `shealth.exercise.extension` | 1 | T3 | no |
| `shealth.tracker.heart_rate` | 30,260 | T1 | 3,259 rows |
| `shealth.tracker.oxygen_saturation`, `health.oxygen_saturation.raw` | 467, 35 | T1 | yes |
| `shealth.tracker.pedometer_step_count` | 9,359 | T1 | no |
| `shealth.tracker.pedometer_day_summary`, `shealth.step_daily_trend` | 1,890, 1,890 | T2 | yes |
| `shealth.tracker.floors_day_summary`, `shealth.activity.day_summary`, `shealth.calories_burned.details` | 434, 773, 777 | T2 | yes |
| `shealth.vitality_score` | 381 | T2 | no |
| `health.advanced_glycation_endproduct` | 416 | T2 | yes |
| `health.advanced_glycation_endproduct.raw`, `health.floors_climbed`, `health.hrv`, `health.movement`, `health.respiratory_rate`, `health.skin_temperature` | 477, 2,559, 3,150, 9,433, 471, 468 | T1 | yes |
| `health.sleep_stage`, `shealth.sleep`, `shealth.sleep_combined`, `shealth.vitality.nap_data`, `shealth.stress` | 37,951, 512, 38, 26, 1 | T1 | no |
| `shealth.sleep_snoring` | 557 | T1 | 453 rows |
| `shealth.sleep_raw_data`, `shealth.stress.histogram`, `health.device_profile`, `health.food_info`, `shealth.best_records` | 8, 1, 4, 1, 19 | T3 | first three only |
| `health.food_intake`, `health.nutrition` | 1, 1 | T1, no end | no |
| `health.ecg`, `shealth.shm_device` | 1, 7 | T1, T3 | skipped by `D6` |

`com.samsung.shealth.exercise` goes through the same chunk endpoint, which delegates it to the existing `US-0014` parser and projection, so External Activities stay consistent. The `US-0014` endpoint stays unchanged (`AC-12`).

### 2.2 Per-record files (`AC-2`)

- A CSV cell whose value ends in `.json` names a file at `jsons/<category>/<first character of the name>/<name>`. Every observed name is `<datauuid>.<field>.json`, where `<field>` equals the header name of the referencing column (31,155 of 31,155).
- The server derives the record and the key from the name alone: record `datauuid` = text before the first `.`, key = `<field>`. It stores the parsed JSON content in `payload.files.<field>` of that record (ADR-0003, Decision 1).
- A file is skipped and counted when its record is not in the archive (`no_record`: excluded category, other source, or no matching row), when it is not valid JSON or holds a `\u0000` that `jsonb` refuses (`invalid_json`), or when Section 3.4 refuses it (`older_export`). The verification export has 37 orphan files (in `report`, `shm_device`, `preferences`, `user_profile`, `ecg`), all from excluded or other-source categories.

---

## 3. Record Rules

### 3.1 Times (`D2`, `D3`)

Columns are matched by header name or by the suffix after the last `.`, as in `US-0014`. All observed times use `YYYY-MM-DD HH:MM:SS.fff` in UTC and offsets use `UTC±HHMM`.

| Rule | When | `start_at` | `end_at` | `utc_offset_minutes` |
| :--- | :--- | :--- | :--- | :--- |
| **T1** | `start_time` column exists | `start_time` | `end_time` if the column exists, else `NULL` | `time_offset`, required: invalid or missing skips the row as `invalid_offset` |
| **T2** | no `start_time`, `day_time` exists | `day_time` | `NULL` | `time_offset` if the column exists, else `NULL` |
| **T3** | neither, `create_time` exists | `create_time` | `NULL` | `time_offset` if the column exists, else `NULL` |
| — | none of the three | row skipped as `invalid_time` | | |

- An unparseable time or `end_time` before `start_time` skips the row as `invalid_time`, as in `US-0014`.
- `day_time` is midnight UTC in 6 of the 7 T2 categories (a local calendar day); `advanced_glycation_endproduct` carries a real instant. Both are stored as given.
- **`D3`:** no T2 or T3 category in the verification export has a `time_offset`, so their offset is `NULL`. The column is already nullable; no schema change. Display: T2 records (calendar days) are formatted as UTC, which shows the recorded day; T3 records (`create_time`, a real instant with unknown offset) are formatted in the profile timezone. ADR-0003 Decision 1 and brief Section 3.7 are amended accordingly.

### 3.2 Identifier (`D4`)

- `source_record_id` = `datauuid`, present and unique in every observed category. Empty, longer than 128 characters, or duplicated in the same chunk skips the row as `invalid_id`.
- **`D4`:** a category with no `datauuid` column (none observed) uses `row-sha256:` + the hex SHA-256 of the row object serialized with sorted keys and no spaces. Identical rows then merge on re-import; a changed row is a new record. `shortcut: row-hash identifier for categories without datauuid, a changed row duplicates; upgrade trigger: a real export has such a category with rows that change between exports.`

### 3.3 Source (`D5`, `D6`)

- A row whose package column (`pkg_name`) is not `com.sec.android.app.shealth` is skipped and counted as `other_source` (ADR-0003, Decision 2).
- **`D5`:** a category with no package column (none observed) is accepted.
- **`D6`:** `health.ecg` (1 row) and `shealth.shm_device` (7 rows) are written by Samsung Health Monitor and are skipped. Two `badge` rows come from `com.samsung.android.wear.shealth`; the category is excluded anyway. If future exports attribute watch data to that package, the rule skips it; the per-category `other_source` count makes this visible.

### 3.4 Payload, merge, and older exports (`AC-7`)

- Envelope: `{"row": {...}, "format_version": "...", "export_id": "...", "files": {...}}`. `row` and `format_version` follow `US-0014`. `export_id` is the 14-digit export stamp from the CSV file names (`<category>.<stamp>.csv`), sent with every chunk, validated as exactly `^\d{14}$`, and compared as text (fixed width, so text order is time order). It is set to the greater of the stored and incoming values whenever the row or any of its files is written.
- **Rows:** the `US-0014` upsert applies to every category, with the `update_time` guard on the category's own `update_time` column (every observed category has one) and `export_id` added to the merged keys. `files` is always kept.
- **Files:** `files.<field>` is written only when the key is missing, or when the chunk's `export_id` is at least the stored one and the content differs; the write also raises the record's `export_id` (above). An older export therefore never overwrites files written by a newer one, even when the newer export left the row unchanged, and an identical re-import rewrites nothing. Rows imported by `US-0014` have no `export_id` and count as oldest.
- **File names are untrusted:** `name` must match `^[^./]{1,128}\.[A-Za-z0-9_.]{1,128}\.json$`, its `<field>` must be a header name present in the record's stored `row` whose cell equals `name`, otherwise the file is skipped as `no_record`. A chunk holds at most 1,000 files.
- **Caps:** `MAX_RECORD_PAYLOAD_BYTES` (64 KiB) stays for `row`. One file's serialized content is capped by the request body (Section 4); the merged `files` of one record are capped at **16 MiB** at write time (largest observed: 2.6 MB), above which the file is skipped as `record_too_large`.

---

## 4. Chunk Limits (`AC-4`, `D7`)

| Limit | Value | Basis |
| :--- | :--- | :--- |
| Request body | **5 MiB**, read and capped before taking a connection (`_read_capped_body`, `US-0014`); larger is `422` `too_large` | Largest file 1.6 MB; largest record's files 2.6 MB; largest CSV row 2.4 kB |
| CSV rows per chunk | **20,000** | `US-0014` `D2`; `sleep_stage` (37,951 rows, 9.3 MB) becomes 2 chunks |
| Server time per chunk | **10 s** at p95, measured locally in task 6 | Same budget as `US-0014`; the full bulk load took 8.3 s. **Measured (2026-12-18, task 6): p95 1.09 s over all 153 chunks** (CSV p95 1.42 s, file p95 1.08 s; slowest chunk 2.13 s; median 0.42 s; 153 of 153 returned `200`). Timed from request send to response body on the same machine, so it includes the local transfer; total import time 64.6 s |
| Chunks for the verification export | about **50 CSV + 87 file chunks** | Greedy packing by record at 5 MiB of raw file bytes. **Real count (task 6): 153 chunks, 42 CSV + 111 file** (planned about 137), with the packing above (largest body 4.97 MB, under the 5.24 MB cap of 5 MiB; 0 `file_too_large`, 0 oversized rows) |

- The client packs by the size of the **serialized request body**, not raw file bytes, with a 5% margin under the cap. File `content` is sent as a JSON value, not a string, so it is not re-escaped; the CSV text is a JSON string, which adds about one byte per row.

- **CSV chunk:** the metadata line, the header, and a contiguous range of data rows, split at row boundaries outside quoted fields. No observed cell contains a newline, but the client splitter is quote-aware.
- **File chunk:** whole files of one category; all files of one record go in the same chunk, so each record is updated once. A record whose files exceed the cap is split by file. A single file over the cap is not sent and is counted on the device as `file_too_large`. `shortcut: one file must fit one 5 MiB request; upgrade trigger: a real export holds a larger file (for example a multi-hour workout), then split by file range or raise the cap with a new measurement.`

---

## 5. Upload Order (`D8`)

1. All CSV chunks, `com.samsung.shealth.exercise` first, then categories in name order, row ranges in file order.
2. All file chunks, by category name, then by record.

Files attach to existing records, so rows must be committed first; a file whose record is still missing is skipped as `no_record` (`AC-2`). The plan is deterministic for a given ZIP and chunk limits, so chunk numbers stay stable across resumes.

---

## 6. Interface Outline

Detailed API and mobile designs belong to tasks 3 and 5; this section fixes only what the rules above need.

### 6.1 API (`apps/api/`)

| Method and path | `operation_id` | Purpose |
| :--- | :--- | :--- |
| `POST /v1/health/samsung-health/archive-imports` | `startHealthArchiveImport` | Starts or takes over the import; returns a new `generation` UUID |
| `POST /v1/health/samsung-health/archive-imports/{generation}/chunks` | `importHealthArchiveChunk` | One chunk, JSON body discriminated by `kind`: `csv` (`export_id`, `csv` text) or `files` (`export_id`, `category`, list of `name` and `content`) |
| `POST /v1/health/samsung-health/archive-imports/{generation}/complete` | `completeHealthArchiveImport` | Sets `last_completed_at` (`AC-8`) |

- Each chunk is one transaction. Order: authentication, body cap (before any connection), then in the transaction consent (`403 health_consent_required`, `AC-9`), the per-user lock `LOCK_USER_HEALTH_DATA_SQL` that `deleteHealthData` also takes, generation check (`409 import_superseded`), parse, write. Taking the lock before the generation check means a chunk either commits before a deletion or sees the generation gone after it (`AC-11`).
- On `409` the client stops, clears its resume state, and does not start a new import on its own.
- CSV chunk response: `category`, `added`, `updated`, `unchanged`, `skipped` by reason. File chunk response: `category`, `files_added`, `files_updated`, `files_unchanged`, `skipped` by reason (`AC-8`).
- `getSamsungHealthIntegration` gains `archived_record_count` (`AC-8`).
- Error and log rules of ADR-0003 Decision 6 apply unchanged (`AC-9`).

### 6.2 Generation and deletion (`AC-11`, `S1`)

Additive table `app.health_archive_imports`, approved as specified:

| Column | Type | Rules |
| :--- | :--- | :--- |
| `user_id` | `UUID` | Primary key, `REFERENCES auth.users(id) ON DELETE CASCADE` |
| `generation` | `UUID NOT NULL` | Replaced by every `startHealthArchiveImport` |
| `started_at` | `TIMESTAMPTZ NOT NULL` | `DEFAULT now()` |

Owner-only RLS with `FORCE`, grants to `authenticated` as for `app.health_data_imports`. `deleteHealthData` deletes this row too, so every later chunk of the old import gets `409` and writes nothing. It holds no progress: the resume state stays on the device (story *Out of Scope*).

Alternative without a schema change: the deleting device cancels its own import and clears its resume state; an import running on another device continues and recreates records. This does not meet `AC-11` across devices.

### 6.3 Mobile (`apps/mobile/`)

- Reads the ZIP as in `US-0014` (300 MiB cap), then inflates only the entries of the current chunk with `unzipSync` and a filter, so memory holds the ZIP plus one chunk.
- Builds the plan (Sections 4 and 5), shows committed over total chunks by category and overall, and keeps `Cancel` responsive by aborting the request in flight (`AC-5`).
- Resume state, keyed by ZIP size, entry count, and export stamp (not the file name, which contains the account name): `generation`, chunk limits version, committed chunk numbers, and per-category counts. Stored in `localStorage` on Web and in a JSON file in the document directory through `expo-file-system` on Android (`AC-6`). It holds no health values.

---

## 7. Verification Additions

Beyond `US-0014` Section 6:

- Parser tests: each time rule, `NULL` offset for T2 and T3, row-hash identifier, missing package column, excluded categories, unknown category archived, `export_id` validation.
- File tests: key and record derived from the name, `no_record`, `invalid_json` including `\u0000`, `older_export`, identical re-import writes nothing, `US-0014` rows keep their data and gain files.
- Chunk tests: `422` over 5 MiB before a connection, `403` without consent, `409` after deletion or a newer generation, quote-aware row splitting on the client.
- Task 6: full chunked import of the verification export locally, recording here the size by the method of Section 1.1 and the p95 chunk time.
