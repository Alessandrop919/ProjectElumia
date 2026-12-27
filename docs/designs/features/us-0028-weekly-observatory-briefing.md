# ProjectElumia US-0028 Technical Design: Weekly Observatory Briefing — Alignment Index

> **Note (Partially Superseded):** The look and layout in Sections 4.2 and 4.3 are replaced by [US-0030](../../requirements/user-stories/US-0030-first-light-home.md) and [US-0031](../../requirements/user-stories/US-0031-first-light-weekly-briefing.md). Scoring, archive reads, API, routes, links between tabs, and reload on focus are unchanged.

- **Author:** Alessandro Petrini
- **Status:** Approved
- **Date:** 2026-12-24
- **Related Story:** [US-0028: Weekly Observatory Briefing — Alignment Index](../../requirements/user-stories/US-0028-weekly-observatory-briefing.md)
- **Related Specs & ADRs:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Sections 3.4 and 3.10), [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md) (`Approved`), [US-0004 design](us-0004-workouts-core.md) (`Approved`), [US-0014 design](us-0014-samsung-health-export-import.md) (`Approved`), [US-0019 design](us-0019-full-health-data-archive.md) (`Approved`), [US-0020 design](us-0020-nutrition-core.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md), [ADR-0003](../../architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md) (`Accepted`)

---

## Overview

`US-0028` adds a **Weekly Alignment Score** (`0–100`) computed on request by FastAPI from data the user already has:

| Pillar | Base weight | Source |
| :--- | ---: | :--- |
| Training | 40% | Elumia workouts in `app.workout_sessions` (`US-0004`) |
| Nutrition | 35% | `app.nutrition_diary_entries` against `app.nutrition_targets` (`US-0020`) |
| Recovery | 25% | Sleep, heart rate variability (HRV), and daily steps in `app.health_records` (`US-0019`) |

One new read-only endpoint feeds two places in the mobile and Web client: a hero card at the top of `Home`, which replaces the `SEC.03 // ACCOUNT & THEME` card, and a new `Weekly Briefing` screen with week navigation, target editing, and links to each day's workouts and meals.

The only schema change is two columns on `app.profiles` (`S1`). A read index on `app.health_records` (`S2`) was measured and is **not** proposed now.

### Terms

| Term | Meaning |
| :--- | :--- |
| **ISO week** | Monday `00:00` to the next Monday `00:00` in `app.profiles.timezone` (`UTC` when missing or invalid). |
| **Completed day / today / future day** | A calendar day before, equal to, or after the current date in that timezone. |
| **Rest day** | A completed day or today with no Elumia workout. |
| **External Activity** | A workout recorded by the watch, in `app.external_activities`. Shown as a badge, never scored. |
| **RMSSD** | The HRV measure, in milliseconds, that Samsung Health stores for every 30-second sample. Higher usually means better recovery. |
| **Archive time rules** | From the `US-0019` design, Section 3.1. Sleep and HRV rows (`T1`) carry UTC start and end plus the recorded UTC offset. Daily step rows (`T2`) carry the calendar day as midnight UTC and no offset. |
| **RLS** | PostgreSQL Row Level Security, forced on every `app` table. |

---

## The Problem

1. **Three separate views.** Training, nutrition, and watch data live in different screens, so the user cannot see how a week fits together.
2. **Missing data is normal.** Some users have no watch or no nutrition targets. Counting a missing pillar as `0` would cap them below `100` while that data is missing.
3. **Unfinished days look like failures.** Calories and steps start from zero each morning, and rest days are part of training.
4. **The archive is raw.** `app.health_records` stores the original Samsung records, so the scoring needs exact field names and rules against double counting (Section 2.3).
5. **HRV is heavy.** One day holds about eight HRV records with 120 samples each. The 46 days a briefing reads hold about 350 records and 3.2 MB of JSON on the verification export, too much to send from the database to the API each time `Home` opens.

## Goals

- Satisfy `AC-1` to `AC-13` of the story, with every score computed in FastAPI.
- Store `weekly_workout_target` and `daily_step_target` on `app.profiles`, readable and editable through the existing profile endpoints.
- Keep the endpoint within **150 ms at p95** locally on the `US-0019` verification export.
- Keep the four existing tabs and all existing `US-0004` and `US-0020` behavior.

## Non-Goals

Everything listed as *Out of Scope* in the story. This design also adds no table, trigger, RLS policy, package, background job, or stored score.

---

## Decisions

`D1` to `D5` resolve the five open points of the story. `D6` and `D7` are further rules this design needs. `S1` and `S2` are the schema gates. The user approved all nine on 2026-12-24.

| # | Question | Decision | Reason and consequence |
| :--- | :--- | :--- | :--- |
| **D1** | Calorie and sleep curves | **Calories:** `100` within `±10%` of target, linear to `0` at `±50%`. **Sleep:** `100` from 7 h to 9 h, linear to `0` at 3 h, and linear from `100` at 9 h to `70` at 11 h and beyond | 5 h of sleep scores `50`, 4 h scores `25`. Long sleep costs a little, because it is often recovery and not a fault. |
| **D2** | HRV baseline curve | Day value: median RMSSD. Baseline: median of the day values in the **28 days before** the day (the mean of the two middle values for an even number), with **at least 7** days present. `100` when the value is at least `95%` of the baseline, linear to `0` at `60%`. Fewer than 7 days: no HRV score, and sleep and steps take its weight | On the verification export, 398 of 406 HRV days reach the 7-day minimum. HRV above the baseline is never penalized. |
| **D3** | Which archive categories and fields | **Three categories:** sleep intervals from `com.samsung.shealth.sleep`, `rmssd` samples from `com.samsung.health.hrv`, `count` from `com.samsung.shealth.step_daily_trend` (Section 2.3). `sleep_combined` and `pedometer_day_summary` are **not read** | The export shows both extra categories are redundant for this purpose. |
| **D4** | API shape | New `GET /v1/observatory/weekly-briefing?week_start=YYYY-MM-DD`; the two targets are added to `GET /v1/me` and `PUT /v1/me/profile` | One response serves both screens. No second endpoint for editing targets. |
| **D5** | Daily score on training and rest days | A day with an Elumia workout has a daily Training score of `100`. A rest day has none, so its score uses only Nutrition and Recovery | Daily and weekly scores share one weighting rule. A user who only trains sees `100` on training days and no score on rest days. |
| **D6** | When does today count? | Workouts, sleep, and HRV count at once. Nutrition counts once today reaches **90% of both the calorie and the protein target**. Steps count once today reaches the **step target** | Missing meals or steps never lower a score before the day is over (`AC-2`). Eating well over the calorie target still can. The next day it counts like any completed day. This narrows the story's term *Elapsed days*, which includes today as soon as a meal is logged. |
| **D7** | When is Training `0` and when is it `N/A`? | A week without Elumia workouts is `N/A` when Nutrition and Recovery are both `N/A` too, or when the user had never logged an Elumia workout before the end of that week. In every other case the formula of `AC-4` applies, including `0` | Adds an `N/A` case that `AC-4` does not describe. Users who never train in Elumia are not penalized, an empty week shows no score, and skipping training in an otherwise tracked week is visible. |
| **S1** | **Schema gate:** targets | Two `NOT NULL` columns with defaults and range checks on `app.profiles` (Section 1.1) | Required by `AC-3`. |
| **S2** | **Schema gate:** index on `app.health_records` | **Do not add one now.** The existing unique key already serves the reads (Section 1.2) | Saving in a local test with a warm cache: about 5 ms per request. The index definition and the trigger to add it are recorded in Section 1.2. |

**Two consequences of the approved formulas:**

- `AC-4` compares workouts done so far with the full weekly target. Early in the current week the Training score is therefore low, and the change against last week is usually negative until later in the week. The screens label the week `in progress`. Pro-rating the target by elapsed days would need a change to `AC-4`, so this design does not do it.
- `AC-7` compares two weeks even when they use different pillars. For example, a week without a new Samsung Health export has no Recovery score, and the total can rise only for that reason. The pillar bars show `N/A` for the missing pillar.

## Architectural Decision Assessment (No New ADR Required)

- **ADR-0001:** the endpoint uses the existing `AuthenticatedDb` dependency, so the token is verified before a connection is taken and every query runs as `authenticated` under RLS.
- **ADR-0002:** the client uses the generated `@elumia/api-client`. `react-native-svg` is already installed.
- **ADR-0003:** the archive stays the only copy of health data, and only the `export` channel exists today. ADR-0003 leaves to `US-0018` how Health Connect types map to archive categories, so `US-0018` must extend the reads of Section 2.3 when it adds its channel.

---

## Critical User Journeys

| CUJ | Given | When | Then |
| :--- | :--- | :--- | :--- |
| **1. No watch** | 3 workouts with a target of 4, 4 days of meals logged, no archive | `Home` opens | The hero card shows a score from `53.3% TRAIN · 46.7% FUEL`, with `RECOV` as `N/A`. The other cards load on their own. |
| **2. Full week** | Workouts, meals, and six weeks of watch data | The user opens `Weekly Briefing` and presses `←`, then `→` | All three pillars, their details, and seven day rows appear for each week. `→` is disabled on the current week. |
| **3. Change targets** | 3 workouts with a target of 4 (`Training = 75`) | The user sets the target to 3 and saves | `Training` becomes `100`, and `Home` and `Profile` show the new target. |
| **4. Open a day** | A day with a workout, an External Activity, and meals | The user taps the workout, the activity, or the meals | The workout detail, the activity detail, or the diary for that date opens. Returning to the `Home` tab shows the briefing again, and it reloads. |
| **5. Empty week** | A past week with no data | The user opens it | The ring shows `—` with the text `No data for this week`, not `0`. |

---

## Technical Plan

```mermaid
flowchart LR
    subgraph Client["apps/mobile (iOS, Android, Web)"]
        Home["home/index.tsx<br/>hero card"]
        Briefing["home/weekly-briefing.tsx"]
        Profile["profile/index.tsx"]
    end
    subgraph API["apps/api"]
        Obs["routers/observatory.py<br/>queries"]
        Score["services/observatory_scoring.py<br/>pure scoring"]
        Me["routers/me.py<br/>targets"]
    end
    subgraph DB["PostgreSQL, app schema, forced RLS"]
        Prof["profiles (S1)"]
        Data["workouts · nutrition ·<br/>health_records · external_activities"]
    end
    Home --> Obs
    Briefing --> Obs
    Briefing --> Me
    Profile --> Me
    Obs --> Score
    Obs --> Prof
    Obs --> Data
    Me --> Prof
```

### 1. Database (`supabase/`)

#### 1.1 Target columns (`S1`, approved)

```sql
ALTER TABLE app.profiles
    ADD COLUMN weekly_workout_target SMALLINT NOT NULL DEFAULT 4
        CONSTRAINT profiles_weekly_workout_target_check
            CHECK (weekly_workout_target BETWEEN 1 AND 14),
    ADD COLUMN daily_step_target INTEGER NOT NULL DEFAULT 8000
        CONSTRAINT profiles_daily_step_target_check
            CHECK (daily_step_target BETWEEN 1000 AND 50000);
```

- PostgreSQL adds a `NOT NULL` column with a constant default without rewriting the table, and `updated_at` does not change.
- The existing grants and owner-only policies on `app.profiles` cover the new columns.
- **Rollback:** drop the two columns; their checks go with them. Only the saved targets are lost.

#### 1.2 Read index on `app.health_records` (`S2`, not proposed)

The existing unique key `(user_id, source, channel, data_type, source_record_id)` narrows a read to one user and category. The date range is then checked row by row, over about 5,500 rows for two years of data in the three categories.

**Measurement (2026-12-24, local, PostgreSQL 17, warm cache).** The recovery rows of the `US-0019` verification export, plus filler rows up to its 102,962 rows, were loaded in random order into a temporary table with the same keys as `app.health_records`. The table was dropped with the session, and had no RLS policies. The window was 46 days.

| Access path | Sleep and steps | HRV daily medians | Pages read (both) |
| :--- | ---: | ---: | ---: |
| Existing unique key | 2.4 ms | 30.9 ms | 6,556 |
| Full table scan | 9.2 ms | 37.4 ms | 17,776 |
| Partial index `S2` (344 kB) | 0.2 ms | 28.0 ms | 1,433 |

Most of the time goes into reading the HRV samples, which an index cannot avoid. The saving is about 5 ms, so the index is left out.

- **Endpoint latency (`TASK-0126`, 2026-12-24):** `getWeeklyObservatoryBriefing` p50 44.3 ms, **p95 48.2 ms**, max 51.8 ms against the 150 ms goal. Local Supabase and API (uvicorn, one process, no reload) on Windows; 5 warm-up then 100 sequential HTTP requests for `week_start=2026-12-14`. Data: the `US-0019` verification export (102,962 records) in a local test account with no workouts or meals logged.
- **Not measured:** a hosted database with a cold cache, where the number of pages read matters more.
- `shortcut: health reads scan all of a user's rows in three categories; upgrade trigger: p95 of getWeeklyObservatoryBriefing over 150 ms on the hosted database, then request approval for the index below.`

```sql
-- Recorded for a later approval. Not part of this story's migration.
CREATE INDEX health_records_recovery_idx
    ON app.health_records (user_id, data_type, start_at DESC)
    WHERE data_type IN (
        'com.samsung.shealth.sleep',
        'com.samsung.health.hrv',
        'com.samsung.shealth.step_daily_trend'
    );
```

### 2. API (`apps/api/`)

#### 2.1 Targets on the profile (`AC-3`)

- `ProfileResponse` gains `weekly_workout_target: int = 4` and `daily_step_target: int = 8000`. The server always sends both. The defaults make them optional in the generated TypeScript types, so existing mobile test fixtures keep compiling when the client is regenerated.
- `ProfileUpsertRequest` gains both as optional strict integers with the bounds of `S1`. As for the other optional fields, omitting one keeps the stored value, and `null` returns `422`.

#### 2.2 Endpoint and queries

`GET /v1/observatory/weekly-briefing`, `operation_id` `getWeeklyObservatoryBriefing`.

**Week.** `week_start` is optional and defaults to the current ISO week. It must be a Monday, not before `2000-01-03`, and not after the current week's Monday; otherwise `422 validation_error`. A user with no profile row gets `UTC` and the default targets.

**Reads.** One transaction covers the requested week `W` and the previous week, needed for the change in score:

| Read | Range | Notes |
| :--- | :--- | :--- |
| Profile | one row | Timezone and targets |
| Workout sessions | both weeks | The local week bounds are converted to UTC so that `workout_sessions_user_performed_idx` applies. `hydrate_session_summaries` (`routers/workouts.py`) then fills in volume, distance, modalities, and `★` counts for week `W`, exactly as History does |
| Earlier workout | before the previous week | `SELECT EXISTS (...)`, for `D7` |
| Nutrition targets and entries | both weeks | Totals use `compute_entry_totals` and `sum_nutrition_totals` (`schemas/nutrition.py`) |
| Sleep and steps | previous Monday − 2 days to `W` + 9 days | Row fields only, never `files` |
| HRV | previous Monday − 30 days to `W` + 9 days | Daily medians computed in SQL (Section 2.3) |
| External Activities | `W` − 2 days to `W` + 9 days | Kept when the local start date, from the stored offset, falls in `W` |

The two extra days on each side cover UTC offsets and sleep that crosses midnight. Every new query filters on `user_id` in addition to RLS; the reused `hydrate_session_summaries` queries rely on RLS and on session ids already filtered by owner. The health queries also filter on `source = 'samsung_health'` and `channel = 'export'`, which lets the unique key apply.

#### 2.3 Reading the archive (`D3`)

The field names and counts below were checked on the verification export (`format_version` `7014003`) on 2026-12-24, reading only headers and totals.

| Signal | Fields | Rule for a calendar day |
| :--- | :--- | :--- |
| **Sleep** | `start_at`, `end_at`, `utc_offset_minutes` | Take the `shealth.sleep` rows whose **end**, in recorded local time, falls on the day. Merge overlapping intervals, then add them up. Cap at 24 h |
| **HRV** | `payload.files.binning_data[].rmssd` | Median of all samples between 1 and 300 ms in the `health.hrv` records that **end** on the day |
| **Steps** | `start_at` (the calendar day), `payload.row.count` | **Largest** `count` among the day's `step_daily_trend` rows. Values in `payload.row` are text: accept only ASCII digits, convert, and ignore results above 200,000 |

What the export shows:

- **Sleep:** 512 rows over 420 days, 76 of them with more than one row and 9 with overlapping rows, so intervals are merged. All 38 `sleep_combined` days also have `sleep` rows, and on 34 of them the merged total equals the combined duration within one minute. On the other four, the day also holds sleep that the combined row leaves out.
- **HRV:** the RMSSD exists only in the per-record JSON file, never in the CSV row. All 298,716 samples have a numeric `rmssd`; 196 fall outside 1–300 ms and are ignored.
- **Steps:** each day has up to three rows: the phone, the watch, and a combined total (`source_type` `-2`). Adding them would double the count. The combined total is present on all 718 days, is never lower than the other rows, and equals the largest `pedometer_day_summary` value every time.

HRV medians are computed in the database, so about 40 small rows travel instead of 3.2 MB:

```sql
SELECT
    ((COALESCE(r.end_at, r.start_at) AT TIME ZONE 'UTC')
        + make_interval(mins => r.utc_offset_minutes))::date AS day,
    percentile_disc(0.5) WITHIN GROUP (ORDER BY v.rmssd) AS rmssd_ms
FROM app.health_records r
CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(r.payload #> '{files,binning_data}') = 'array'
         THEN r.payload #> '{files,binning_data}' ELSE '[]'::jsonb END
) AS b(bin)
CROSS JOIN LATERAL (
    SELECT CASE WHEN jsonb_typeof(b.bin -> 'rmssd') = 'number'
                THEN (b.bin ->> 'rmssd')::numeric END
) AS v(rmssd)
WHERE r.user_id = %s AND r.source = 'samsung_health' AND r.channel = 'export'
  AND r.data_type = 'com.samsung.health.hrv'
  AND r.start_at >= %s AND r.start_at < %s
  AND v.rmssd BETWEEN 1 AND 300
GROUP BY 1
```

Unexpected or missing fields give no value for that day, never an error. Database errors on health data return the generic `500` and log only the SQLSTATE, as in `routers/health.py` (ADR-0003, Decision 6).

**Known limit:** an export made during the day holds a partial step count for that day. From the next day it counts as complete, until a newer export is imported. With sleep and HRV data, this moves a weekly score by less than one point. For a user whose archive holds only steps, it can pull that week's Recovery down noticeably. `shortcut: steps of the export day may be partial; upgrade trigger: users report low scores on export days, or US-0018 brings daily sync.`

#### 2.4 Scoring

The scoring is a pure module, `services/observatory_scoring.py`, that uses `Decimal` and rounds half up. Component scores stay unrounded inside a day. Averages over the week use unrounded daily values. Every score that is returned is rounded to a whole number, and the combining function below always takes rounded scores, so the figures on screen reproduce the total.

**Combining scores.** One function serves the week, the day, and Recovery. It takes the parts that have a score and divides by the sum of their weights:

`score = round(Σ(weight × score) / Σ(weight))`

With no part available the result is `null`. Effective weights are reported with one decimal, and every combination of the weights in use adds up to `100.0`.

**Daily values.** Future days have no scores.

| Score | Formula |
| :--- | :--- |
| Calories | `clamp((0.50 − abs(consumed / target − 1)) / 0.40 × 100, 0, 100)` |
| Protein | `min(100, consumed / (0.90 × target) × 100)`; `100` when the target is `0` |
| Nutrition | `0.60 × calories + 0.40 × protein`, on days with at least one entry |
| Sleep, with `h` hours | `h < 7`: `max(0, (h − 3) / 4 × 100)`; `7 ≤ h ≤ 9`: `100`; `h > 9`: `max(70, 100 − (h − 9) × 15)` |
| HRV, with `r` = value / baseline | `clamp((r − 0.60) / 0.35 × 100, 0, 100)` |
| Steps | `min(100, steps / target × 100)` |
| Recovery | Sleep 50, HRV 30, Steps 20, each rounded, then combined |
| Training | `100` with at least one Elumia workout, otherwise none |
| Day alignment | Training 40, Nutrition 35, Recovery 25, combined |

**Today (`D6`).** Until calories and protein both reach 90% of their targets, today has no Nutrition score and is left out of the weekly Nutrition values. A protein target of `0` counts as reached. Until steps reach their target, today has no Steps score and is left out of the weekly average. The amounts are still returned and shown.

**Weekly values.**

- **Training:** `min(100, round(sessions / weekly_workout_target × 100))`, or `null` under `D7`. Sessions dated after today are ignored.
- **Nutrition:** `round(0.80 × mean(daily Nutrition) + 0.20 × logged_days / elapsed_days × 100)`, using unrounded daily scores. `elapsed_days` is the number of completed days, plus today once it counts. `logged_days` is how many of those same days have at least one entry, so an uncounted today and meals logged for future days never enter. Without nutrition targets, today never counts. The result is `null` when `logged_days` is `0` or there are no nutrition targets.
- **Recovery:** the average of each sub-score over the days that have it, rounded, then combined with weights 50, 30, and 20.
- **Alignment:** Training 40, Nutrition 35, Recovery 25, combined. `null` when all three are `null`.
- **Change:** this week's score minus the previous week's, or `null` if either is missing.

**Worked example.** Training `75`, Nutrition `82`, no watch data: `(40 × 75 + 35 × 82) / 75 = 78.27`, shown as `78` with weights `53.3%` and `46.7%`.

Both weeks use the current targets, because target history is not stored. Changing a target therefore changes past scores too.

#### 2.5 Response

```text
WeeklyObservatoryBriefingResponse
  timezone: str
  week_start_date, week_end_date: date
  is_current_week: bool
  alignment_score: int | null
  previous_week_alignment_score: int | null
  delta_vs_previous_week: int | null
  training
    score: int | null
    effective_weight_pct: float            # 0.0 when score is null
    sessions_count, weekly_workout_target: int
    total_volume_kg, total_distance_km: float
    pr_count: int
  nutrition
    score: int | null
    effective_weight_pct: float
    targets_configured: bool
    logged_days, elapsed_days: int
    avg_calories_kcal, avg_protein_g: float | null       # over logged_days
    target_calories_kcal: int | null
    target_protein_g: float | null
  recovery
    score: int | null
    effective_weight_pct: float
    sleep, hrv, steps                      # each has the three fields below
      score: int | null
      effective_weight_pct: float
      days_count: int
    sleep.avg_minutes: int | null
    hrv.avg_ms, hrv.baseline_ms: float | null            # one decimal
    steps.avg_steps: int | null
    steps.daily_step_target: int
  days: 7 items, Monday to Sunday
    date: date
    status: "completed" | "in_progress" | "future"
    alignment_score, training_score, nutrition_score, recovery_score: int | null
    workouts: list
      id: UUID
      title: str
      duration_seconds: int | null
      modalities: list["strength" | "cardio"]
      pr_count: int
    external_activities: list
      record_id: UUID
      activity_type: str                   # the existing activity type values
      duration_seconds: int | null
    nutrition
      entry_count: int
      consumed: NutritionTotalsResponse
    recovery
      sleep_minutes: int | null
      hrv_ms: float | null                 # one decimal
      steps: int | null
      steps_counted: bool
```

- All numbers round half up. Averages of calories and grams have one decimal, as in `NutritionTotalsResponse`.
- `steps_counted` is `false` only when today has a step count that `D6` leaves out.
- `days_count` is the number of days that produced the sub-score. The averages next to it cover the same days.
- Each HRV day is scored against its own baseline. For display, `hrv.baseline_ms` is the baseline of the latest scored day in the week, or `null` if none was scored.
- Recovery sub-signal weights are shares of Recovery (50, 30, 20 before re-weighting).
- Missing averages are `null`.

### 3. Shared client (`packages/api-client/`)

Re-export `openapi.json` and regenerate the client as described in its [README](../../../packages/api-client/README.md). All changes are additive.

### 4. Mobile and Web (`apps/mobile/`)

#### 4.1 Navigation

`(app)/home.tsx` becomes a folder with its own stack, like `workouts`, `nutrition`, and `profile`: `home/_layout.tsx`, `home/index.tsx`, and `home/weekly-briefing.tsx`. The tab name stays `home`, so the dock keeps four tabs.

**Side effect to handle:** inside the new stack, `useNavigation().getState()` returns the `home` stack and no longer the tabs. `openHistory` and `openNutritionDiary` need the tabs state to close leftover screens in the target tab. Their callers on `Home` (`WeeklySummaryCard`, `DailyNutritionCard`) and on the new screen must pass `navigation.getParent()?.getState()`.

#### 4.2 `Home` (`AC-9`, `AC-12`)

- **Header:** a line under the email shows timezone, units, and active theme (`Europe/Rome · Metric · Umbra`), with a `Profile →` button. The `SEC.03 // ACCOUNT & THEME` card is removed.
- **Hero card `OBS.00 // WEEKLY ALIGNMENT`**, first on the page:
  - the ring with the score, or `—`;
  - the change (`[delta: +6]`, or `[prev: n/a]`) and `[status: in progress]` on the current week;
  - three bars, `TRAIN`, `FUEL`, and `RECOV`, each with its score and effective weight, or `N/A`;
  - a line with the formula in use and the two targets.
- Tapping the card opens `Weekly Briefing`.
- The card loads on focus, with its own loading, error with retry, and empty states, following the `WeeklySummaryCard` pattern. A failure never affects the other cards.

The ring uses `react-native-svg` with theme colors only. Its accessibility label reads the score and the change as a sentence.

#### 4.3 `Weekly Briefing` (`AC-10`, `AC-11`, `AC-12`)

| Block | Content |
| :--- | :--- |
| **Top bar** | Back, title, `Targets`, and `←` / dates / `→`. `→` is disabled on the current week |
| **`OBS.01 // ALIGNMENT INDEX`** | Larger ring, change against the previous week, and formula with effective weights. An empty week shows `No data for this week`; the current one adds `+ Log Workout` and `+ Log Food` |
| **`OBS.02 // PILLARS`** | Training: sessions against target, volume, distance, `★` count. Nutrition: days logged, calories and protein against target, or a link to set targets. Recovery: sleep, HRV against baseline, and steps, each with its number of days (`3/7 days`), or a link to `Integrations`. Without an HRV score: `Baseline building` if some day has an HRV value, otherwise `No HRV this week` |
| **`OBS.03 // DAILY ALIGNMENT`** | Seven rows, Monday to Sunday |

**Day row.** It shows the weekday, date, score or `—`, text tags (`[rest]`, `[in progress]`, `[upcoming]`, `[pr: ★ 2]`), and one line of sleep, HRV, and steps. Its links sit side by side, never nested:

- links to other tabs use `router.navigate(href, { withAnchor: true })`, as `Home` does today. Back then stays in that tab, and the briefing is still open in the `Home` tab;
- each Elumia workout opens `/(app)/workouts/<id>`; a day without workouts links to `Workouts` history;
- each External Activity opens `/(app)/workouts/external/<record_id>` and is labeled `Samsung Health`;
- the nutrition totals open the diary on that date. `openNutritionDiary` gains an optional `date`, which the `Nutrition` route already accepts.

Today's meals (when targets exist but there is no Nutrition score) and steps (when `steps_counted` is `false`) carry the text `not counted yet`. Future days have no links.

**Targets.** A modal edits both targets, checks the bounds, saves through `upsertMyProfile` with the current `display_name` (a required field) and both targets, updates the profile in `AuthProvider`, and reloads the briefing. `Profile` gets the same two fields in its preferences section.

**Freshness.** The screen reloads on focus, so edits made in other tabs appear on return.

---

## Alternatives Considered

### Alternative A: Store a weekly score

- **Pros:** `Home` reads one row.
- **Cons:** Any edit to a past workout, meal, target, timezone, or import would make it wrong. The story excludes background jobs and stored snapshots.
- **Reason for rejection:** the slowest reads, on the health archive, take about 33 ms in the local test of Section 1.2.

### Alternative B: Compute the score on the client

- **Pros:** No new endpoint.
- **Cons:** The story requires scoring on the server, and the client would need many requests and the raw health records.
- **Reason for rejection:** contradicts an approved constraint.

### Alternative C: Fetch HRV samples and compute medians in Python

- **Pros:** All health rules live in one Python module.
- **Cons:** Moves about 3.2 MB per request from the database to the API and parses it, on every `Home` focus.
- **Reason for rejection:** the database returns the same medians in about 30 ms.

### Alternative D: Score days on Nutrition and Recovery only

- **Pros:** No daily Training value to define.
- **Cons:** A user who only logs workouts would see seven empty rows next to a weekly score of `100`.
- **Reason for rejection:** `D5` is clearer and uses the same rule as the week.

---

## Risks & Mitigations

| Risk | Mitigation or accepted limit | Section |
| :--- | :--- | :--- |
| Latency on a hosted database with a cold cache is unknown | Measure after deployment; the index is ready to propose | 1.2 |
| Health data exposure | RLS, explicit `user_id` filters, no health values in logs or errors, only daily totals returned | 2.2, 2.3 |
| Samsung changes a field name in a later export | That signal becomes `N/A`; nothing fails. Checked on one export format only | 2.3 |
| Partial steps on the export day | Accepted until the next import | 2.3 |
| Changing a target changes past scores | Accepted: target history is not stored | 2.4 |
| Low Training score early in the week, and changes caused by a missing pillar | `in progress` label, `N/A` bars, and the formula in use | Decisions |

---

## Non-Functional Requirements

- **Security and privacy (`AC-1`):** `401` before any connection is taken; RLS on every query, plus explicit `user_id` filters on every new one; no health value in logs or error messages.
- **Performance:** 150 ms at p95 locally. Measured at the end of the API work on the verification export: 100 sequential HTTP requests for the latest week with data, after 5 warm-up requests. The result is recorded in Section 1.2. If it is above 150 ms, stop and ask the user. The existing 5-second statement timeout applies.
- **Accessibility (`AC-12`):** every state is written as text, not only shown by color. Buttons have labels and disabled states.
- **Rollout:** migration, then API, then client. Older clients ignore the new fields.
- **Rollback:** revert the client and API, then drop the two columns.

---

## Detailed Implementation Plan

### Files

Paths are relative to `apps/api/` in rows 2 to 7 and to `apps/mobile/` in rows 9 to 14.

| # | Path | Change |
| :--- | :--- | :--- |
| 1 | `supabase/migrations/<next timestamp>_add_observatory_targets.sql` | **Create** (`S1` approved 2026-12-24). SQL of Section 1.1 with a rollback comment |
| 2 | `src/api/schemas/profile.py`, `src/api/routers/me.py` | **Modify.** Add both targets to the response, the request, `_OPTIONAL_NON_NULL_FIELDS`, both SQL statements (after the existing columns), and `_row_to_profile`. The insert uses `COALESCE(%s, 4)` and `COALESCE(%s, 8000)`; the update keeps the stored value |
| 3 | `src/api/services/observatory_scoring.py` | **Create.** Pure functions: one per daily score of Section 2.4, `combine_scores`, `merge_sleep_minutes`, `daily_steps`, `hrv_baseline` (`statistics.median`), and `score_week`, which is called for both weeks |
| 4 | `src/api/services/timezones.py`, `src/api/routers/workouts.py`, `src/api/routers/nutrition_diary.py` | **Create / modify.** Both routers hold the same private `_resolve_valid_timezone`. Move it to the new module as `resolve_valid_timezone` and use it in all three routers; no behavior change |
| 5 | `src/api/schemas/observatory.py` | **Create.** Response models of Section 2.5 |
| 6 | `src/api/routers/observatory.py`, `src/api/main.py` | **Create / modify.** Endpoint, week validation, and the reads of Section 2.2. A module-level `_utc_now()` lets tests set the clock, as in `nutrition_diary.py`. Reuse `_fetch_targets` and `_row_contribution` from that router; the second needs the columns of `_ENTRY_COLUMNS` first and in order. Register the router |
| 7 | `tests/test_observatory_scoring.py`, `tests/test_observatory_router.py` | **Create** |
| | `tests/test_me_endpoints.py`, `tests/test_rls_integration.py` | **Modify.** In the first, `_StoredProfile` and `_FakeCursor` gain both fields, four more upsert parameters, and two more row columns |
| 8 | `packages/api-client/openapi.json`, `packages/api-client/src/generated/*` | **Regenerate** |
| 9 | `src/features/observatory/`: `AlignmentRing.tsx`, `WeeklyAlignmentHeroCard.tsx`, `WeeklyBriefingView.tsx`, `BriefingTargetsModal.tsx` | **Create** |
| 10 | `src/app/(app)/home/_layout.tsx`, `index.tsx`, `weekly-briefing.tsx` | **Create** from `src/app/(app)/home.tsx`, which is deleted. The layout copies `profile/_layout.tsx` |
| 11 | `src/features/nutrition/DailyNutritionCard.tsx`, `src/features/nutrition/open-nutrition-diary.ts` | **Modify.** Parent tabs state (Section 4.1); optional `date` |
| 12 | `src/app/(app)/profile/index.tsx` | **Modify.** Two target fields, initialized with `?? 4` and `?? 8000` because the generated types are optional |
| 13 | `jest.setup.ts` | **Modify.** Add `getParent: () => undefined` to the `useNavigation` mock |
| 14 | `src/features/observatory/__tests__/weekly-alignment-card.test.tsx`, `weekly-briefing.test.tsx` | **Create** |
| | `src/features/profile/__tests__/home-shell.test.tsx`, `src/features/profile/__tests__/profile-flow.test.tsx` | **Modify.** `mockHomeApi` answers the briefing request |
| | `src/features/nutrition/__tests__/targets-and-home-card.test.tsx` | **Modify.** Add `getParent` to its `useNavigation` override and a briefing answer to `setupHomeFetch` |
| | `src/features/nutrition/__tests__/formatting.test.ts` | **Modify.** The `date` argument of `openNutritionDiary` |
| | `src/features/workouts/__tests__/history-navigation.test.tsx` | **Modify.** It uses the real router: mount `(app)/home/_layout` and `(app)/home/index` instead of `(app)/home` |
| 15 | `README.md`, `apps/README.md`, `supabase/README.md`, `apps/api/README.md`, `apps/api/src/api/README.md`, `apps/api/tests/README.md`, `packages/api-client/README.md`, `apps/mobile/README.md` | **Modify** where the contract changed |

Two `Home` tests pick the focus effect by its position (`targets-and-home-card.test.tsx`, `home-shell.test.tsx`). The new card adds an effect, so they must find theirs in another way.

Reuse on the client: `units.ts` for volume, distance, and duration; `nutrition/formatting.ts` for calories, macros, and `stepIsoDate`; `health/activity-labels.ts` for activity names.

### Tests

| Area | Cases |
| :--- | :--- |
| **Scoring** | Each curve at and around its limits; protein target `0`; 6 and 7 baseline days; an even number of baseline days (middle values 40 and 50 give 45); the baseline excludes the day itself; overlapping, split, and midnight-crossing sleep; three step rows in one day, with `count` as text; malformed values; `D6` just below and at each threshold, with calories reached and protein not; meals logged for a future day; no targets; `D7` cases; all eight pillar combinations with their effective weights; the worked example; a rest day scored on Nutrition and Recovery only |
| **Endpoint** | `401` without a connection; Tuesday, future, and too-early `week_start`; no profile row; day `status` values and empty future days; previous score and change, positive, negative, and `null`; a changed target changes the next response; `America/Los_Angeles` and `Pacific/Kiritimati` week limits and a daylight-saving week; External Activities not counted; HRV medians from stored JSON, including missing and malformed files; `500` without health values |
| **Profile API** | Defaults, bounds, `null`, booleans, and unchanged values when omitted |
| **Isolation** | A second user's workouts, meals, targets, health records, and activities never affect the briefing; the two check constraints |
| **`Home`** | Hero card states; the ring's accessibility label; `N/A` text; header line and `Profile →`; the old card is gone; four tabs; `Diary` and `History` still close leftover screens |
| **`Weekly Briefing`** | One, two, and three pillars; empty, loading, and error states; week navigation and disabled `→`; `not counted yet`; day links; targets saved and reloaded; units; reload on focus |
| **`Profile` screen** | View, validate, and save both targets |

### Order of work

Each step covers one area. The whole story ships in one pull request.

1. **`supabase`:** migration (row 1).
2. **`apps/api`:** scoring module with its tests (row 3).
3. **`apps/api`:** profile targets (row 2) and the timezone helper (row 4), with a new `openapi.json` export.
4. **`apps/api`:** endpoint (rows 5 and 6), integration tests, the latency measurement, and a new `openapi.json` export.
5. **`packages/api-client`:** generate and build the client.
6. **`apps/mobile`:** `home` stack, hero card, header, and `Profile` fields. The card opens a minimal `Weekly Briefing` route.
7. **`apps/mobile`:** full `Weekly Briefing` screen, targets modal, and day links.
8. **`docs`:** `README.md` contracts (row 15).

### Verification

```text
pnpm exec supabase db reset
uv run --directory apps/api ruff check
uv run --directory apps/api pytest -rs
uv run --directory apps/api python scripts/export_openapi.py --check
pnpm --filter @elumia/api-client run generate
pnpm --filter @elumia/api-client run build
pnpm --filter @elumia/api-client run typecheck
pnpm run typecheck:mobile
pnpm run lint:mobile
pnpm --filter mobile run test
node scripts/verify-governance.mjs
```

`supabase db reset` erases the local database, so export anything needed first. RLS tests need the local Supabase stack; report them as skipped if it is not running. Then walk through CUJs 1 to 5 on Web and on one native build, with one dark and one light theme, in metric and imperial units.
