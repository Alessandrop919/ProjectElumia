# ProjectElumia US-0042 Technical Design: Body Data, Suggested Targets & Energy Rules

- **Author:** Alessandro Petrini
- **Status:** Draft (awaiting user approval before TASK-0329)
- **Date:** 2026-12-29
- **Related Stories:** [US-0042: Body Data and Suggested Targets](../../requirements/user-stories/US-0042-body-data-suggested-targets.md), [US-0043: Session Report](../../requirements/user-stories/US-0043-session-report.md) (`AC-5`)
- **Related Specs & ADRs:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Sections 3.5, 3.8, and 3.13), [US-0004 design](us-0004-workouts-core.md) (`Approved`), [US-0020 design](us-0020-nutrition-core.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

---

## Overview

This document specifies the database schema, energy equations, API contracts, privacy guardrails, and required UI copy for:

1. **Optional private body data (`US-0042` `AC-1`–`AC-4`, `AC-9`):** One lazy `1:1` row per user in a dedicated table `app.body_data` storing nullable weight (`kg`), height (`cm`), birth year, sex (including `prefer_not_to_say`), activity level, and weight goal, isolated by PostgreSQL `FORCE ROW LEVEL SECURITY`.
2. **Suggested daily nutrition targets (`US-0042` `AC-5`–`AC-8`):** Pure server-side equations in `apps/api/src/api/services/energy.py` proposing daily calories, protein, carbohydrates, and fat via Mifflin-St Jeor, standard activity multipliers, goal calorie adjustments, AMDR macro splits, sex-aware clinical calorie floors, and an under-18 gate. Suggestions are read-only and never overwrite `app.nutrition_targets` without explicit user action.
3. **Estimated workout calories burned (`US-0043` `AC-5`):** Pure server-side estimation in `energy.py` using verified **2024 Adult Compendium of Physical Activities** MET codes, session modalities, average RPE, session duration, and the caller's current body weight. Estimates are computed on read and never persisted or added to nutrition targets.

> **Human Approval Gate:** No migration (`TASK-0329`) or code (`TASK-0330`–`TASK-0336`, `TASK-0338`, `TASK-0344`) may start until the user explicitly approves the schema in Section 1 and the numerical constants and formulas in Sections 2–3.

---

## Goals & Non-Goals

### Goals

- Satisfy `US-0042` (`AC-1`–`AC-9`) and `US-0043` (`AC-5`) with zero new runtime or dev packages.
- Isolate personal health data in its own table (`app.body_data`), never exposed through PostgREST, never returned by unrelated endpoints, and never written to logs or error responses.
- Guarantee every suggested target satisfies `app.nutrition_targets` bounds (`calories_kcal` `500..15000`, each macro `0..2000 g`) across all valid body-data inputs.
- Provide deterministic `Decimal` (`ROUND_HALF_UP`) math and worked numerical examples covering all downstream unit-test cases (`TASK-0333`, `TASK-0338`).

### Non-Goals

- Weight history, trends (`US-0011`), body fat percentage, other body measurements, or medical conditions.
- Automatic target updates when body data changes or workouts are logged (`US-0042` `AC-7`; activity level already accounts for regular training).
- Watch-recorded workout calories or matching with Samsung Health (`US-0017`).
- Asking for body data during first-time onboarding (`US-0042` `AC-9`).

---

## 1. Database Schema (`supabase/`)

### 1.1 Table `app.body_data`

Follows [supabase/AGENTS.md](../../../supabase/AGENTS.md) and the lazy `1:1` pattern of `app.nutrition_targets`: users who have not entered body data have zero rows. Every domain column is nullable so any field can be omitted or cleared (`US-0042` `AC-1`).

| Column | PostgreSQL Type | Nullable | Bounds / Allowed Values | Unit / Notes |
| :--- | :--- | :--- | :--- | :--- |
| `user_id` | `UUID` | `NOT NULL` (`PK`) | `REFERENCES auth.users(id) ON DELETE CASCADE` | Primary key covers FK and RLS owner lookups |
| `weight_kg` | `NUMERIC(5, 2)` | `NULL` | `20.00` to `350.00` | Kilograms; 2 decimals allow zero-drift `lb ↔ kg` round-trip |
| `height_cm` | `NUMERIC(5, 1)` | `NULL` | `100.0` to `250.0` | Centimeters; 1 decimal allows zero-drift `ft/in ↔ cm` round-trip |
| `birth_year` | `SMALLINT` | `NULL` | `1900` to `2100` (DB `CHECK`); `<= current_year` (API) | Calendar year only (no month/day collected for privacy minimization) |
| `sex` | `TEXT` | `NULL` | `'female'`, `'male'`, `'prefer_not_to_say'` | Both `NULL` and `'prefer_not_to_say'` use the mean of male/female BMR |
| `activity_level` | `TEXT` | `NULL` | `'sedentary'`, `'lightly_active'`, `'moderately_active'`, `'very_active'`, `'extra_active'` | Includes regular exercise/training |
| `goal` | `TEXT` | `NULL` | `'lose'`, `'maintain'`, `'gain'` | Weight-management direction |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | `DEFAULT now()` | Row creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | `DEFAULT now()` | Maintained by `app.set_updated_at()` trigger (`SET search_path = ''`) |

> **Under-18 storage note:** `app.body_data` permits storing a valid `birth_year` corresponding to an age under 18 (within `1900..current_year`). The minimum-age rule (`< 18` -> no suggestion) is enforced at suggestion time (`GET /v1/nutrition/targets/suggestion`), allowing `TASK-0333` and `TASK-0336` to return and render the explicit `under_18` state.

### 1.2 Migration SQL (`TASK-0329`)

```sql
-- US-0042 (TASK-0329):
-- Creates the private per-user table app.body_data in the PostgREST-isolated
-- `app` schema with nullable health attributes, range CHECK constraints,
-- ON DELETE CASCADE from auth.users, updated_at trigger, least-privilege
-- `authenticated` grants, and ENABLE + FORCE ROW LEVEL SECURITY owner-only
-- policies. Zero rows are seeded. Passwordless.
--
-- Rollback (permanently deletes body data only; profiles and nutrition targets
-- are unaffected):
-- DROP TABLE app.body_data;

CREATE TABLE app.body_data (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    weight_kg NUMERIC(5, 2),
    height_cm NUMERIC(5, 1),
    birth_year SMALLINT,
    sex TEXT,
    activity_level TEXT,
    goal TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT body_data_weight_kg_check CHECK (
        weight_kg IS NULL OR (weight_kg >= 20 AND weight_kg <= 350)
    ),
    CONSTRAINT body_data_height_cm_check CHECK (
        height_cm IS NULL OR (height_cm >= 100 AND height_cm <= 250)
    ),
    CONSTRAINT body_data_birth_year_check CHECK (
        birth_year IS NULL OR (birth_year BETWEEN 1900 AND 2100)
    ),
    CONSTRAINT body_data_sex_check CHECK (
        sex IS NULL OR sex IN ('female', 'male', 'prefer_not_to_say')
    ),
    CONSTRAINT body_data_activity_level_check CHECK (
        activity_level IS NULL OR activity_level IN (
            'sedentary',
            'lightly_active',
            'moderately_active',
            'very_active',
            'extra_active'
        )
    ),
    CONSTRAINT body_data_goal_check CHECK (
        goal IS NULL OR goal IN ('lose', 'maintain', 'gain')
    )
);

-- Reuses app.set_updated_at() (defined with SET search_path = '' in
-- 20261202000001_create_app_profiles_and_rls.sql).
CREATE TRIGGER set_app_body_data_updated_at
    BEFORE UPDATE ON app.body_data
    FOR EACH ROW
    EXECUTE FUNCTION app.set_updated_at();

REVOKE ALL ON TABLE app.body_data FROM PUBLIC, anon, authenticated, elumia_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE app.body_data TO authenticated;

ALTER TABLE app.body_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.body_data FORCE ROW LEVEL SECURITY;

CREATE POLICY body_data_select_own
    ON app.body_data
    FOR SELECT
    TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY body_data_insert_own
    ON app.body_data
    FOR INSERT
    TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY body_data_update_own
    ON app.body_data
    FOR UPDATE
    TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY body_data_delete_own
    ON app.body_data
    FOR DELETE
    TO authenticated
    USING (user_id = (SELECT auth.uid()));
```

### 1.3 Security, Privacy & Logging Constraints

1. **PostgREST isolation:** `app` stays excluded from `supabase/config.jsonc` (`api.schemas`).
2. **Fail-closed role:** `elumia_api` (`NOINHERIT NOBYPASSRLS`) has zero direct grants on `app.body_data`; all queries run inside `AuthenticatedDb` after JWT verification with `SET LOCAL ROLE authenticated`.
3. **Owner-only API boundary (`US-0042` `AC-3`):** Only `GET /v1/me/body` and `PUT /v1/me/body` return raw body-data fields. `GET /v1/nutrition/targets/suggestion` returns only derived targets and explanation parameters (`bmr_kcal`, `tdee_kcal`, multiplier, delta, macro percentages, flags), never raw weight/height/birth year/sex. `WorkoutSessionDetailResponse` returns only `estimated_kcal` and `calories_missing_weight_only`, never `weight_kg`.
4. **Zero health values in logs or error messages (`US-0042` `AC-2`, `AC-3`):**
   - Validation errors (`422`) on `/v1/me/body` must **not** echo submitted input values (`weight_kg`, `height_cm`, `birth_year`, `sex`, `activity_level`, `goal`). Because Pydantic v2 includes `"input"` in `RequestValidationError` items by default, the `/v1/me/body` validation handler must strip `"input"` and any raw value text from error details, returning only field path, error type/code, and generic range/type message.
   - Database errors on `app.body_data` must return the generic `500` envelope and log only the PostgreSQL `SQLSTATE` (matching `routers/health.py`).

---

## 2. Suggested Daily Targets (`US-0042` `AC-5`–`AC-8`)

All calculations live as pure functions in `apps/api/src/api/services/energy.py` using Python `Decimal` and `ROUND_HALF_UP`. Intermediate BMR, TDEE, and raw calorie targets stay unrounded until the rounding steps below.

### 2.1 Eligibility, Age Calculation & Precedence

1. **Calendar year resolution:** Resolve `today` in the caller's `app.profiles.timezone` via `resolve_valid_timezone` (`services/timezones.py`), falling back to `"UTC"` if no profile row exists or the timezone is invalid.
2. **Age from `birth_year`:** `age_years = today.year - birth_year`.
3. **Evaluation precedence:**
   - **Step 1 (`under_18`):** If `birth_year is not None` and `age_years < 18`, return `status = "under_18"`, `missing_fields = []`, `suggestion = null`. Checking this first avoids prompting an under-18 user to enter weight/height/goal only to reject them afterward.
   - **Step 2 (`missing_data`):** Required fields are `weight_kg`, `height_cm`, `birth_year`, `activity_level`, and `goal` (`sex` is optional). If one or more are `None`, return `status = "missing_data"`, `missing_fields` in canonical order `["weight_kg", "height_cm", "birth_year", "activity_level", "goal"]` (filtered to `None` fields), and `suggestion = null`.
   - **Step 3 (`available`):** Compute and return `status = "available"`, `missing_fields = []`, and `suggestion`.

### 2.2 Step-by-Step Formulas

Let $W = \text{weight\_kg}$, $H = \text{height\_cm}$, and $A = \text{age\_years}$.

#### Step A — Basal Metabolic Rate (Mifflin-St Jeor, 1990) [Ref 1]

| `sex` | Equation (kcal/day) | `sex_averaged` |
| :--- | :--- | :--- |
| `'male'` | $\text{BMR} = 10W + 6.25H - 5A + 5$ | `false` |
| `'female'` | $\text{BMR} = 10W + 6.25H - 5A - 161$ | `false` |
| `null` or `'prefer_not_to_say'` | $\text{BMR} = \dfrac{\text{BMR}_{\text{male}} + \text{BMR}_{\text{female}}}{2} = 10W + 6.25H - 5A - 78$ | `true` |

Guard against negative BMR at extreme schema corners (e.g., `20 kg`, `100 cm`, `birth_year = 1900` in future years): $\text{BMR} = \max(0,\; \text{BMR})$. Displayed `bmr_kcal = round_half_up(BMR)` to the nearest `1 kcal`.

#### Step B — Total Daily Energy Expenditure (TDEE) [Ref 2]

Activity level already includes regular training; estimated workout calories (`Section 3`) are **never** added.

| `activity_level` | Multiplier | Plain-Language Guidance |
| :--- | ---: | :--- |
| `'sedentary'` | `1.2` | Little or no regular exercise, mostly seated day |
| `'lightly_active'` | `1.375` | Light exercise or training 1–3 days/week |
| `'moderately_active'` | `1.55` | Moderate exercise or training 3–5 days/week |
| `'very_active'` | `1.725` | Hard exercise or training 6–7 days/week |
| `'extra_active'` | `1.9` | Very hard daily training or physical job plus training |

$$\text{TDEE} = \text{BMR} \times \text{activity\_multiplier}$$

Displayed `tdee_kcal = round_half_up(TDEE)` to the nearest `1 kcal`.

#### Step C — Goal Calorie Adjustment [Ref 3, Ref 4]

| `goal` | `goal_delta_kcal` | Rationale |
| :--- | ---: | :--- |
| `'lose'` | `−500` | Lower end of the clinical `500–750 kcal/day` deficit recommended for adult weight loss [Ref 3] |
| `'maintain'` | `0` | Daily energy balance |
| `'gain'` | `+300` | Conservative daily surplus supporting lean mass gain while limiting excess fat gain [Ref 4] |

$$\text{raw\_target\_kcal} = \text{TDEE} + \text{goal\_delta\_kcal}$$

#### Step D — Clinical Calorie Floor & Rounding [Ref 3, Ref 5]

| `sex` | `calorie_floor_kcal` | Source |
| :--- | ---: | :--- |
| `'female'` | `1200` | Clinical minimum for unsupervised adult diets (women) [Ref 3, Ref 5] |
| `'male'` | `1500` | Clinical minimum for unsupervised adult diets (men) [Ref 3, Ref 5] |
| `null` or `'prefer_not_to_say'` | `1350` | Exact mean of the two clinical floors: $(1200 + 1500) / 2$ |

- `calorie_floor_applied = (raw_target_kcal < calorie_floor_kcal)`
- `clamped_kcal = max(calorie_floor_kcal, raw_target_kcal)`
- `calories_kcal`: round `clamped_kcal` to the **nearest 10 kcal** (`(clamped_kcal / 10).quantize(Decimal("1"), ROUND_HALF_UP) * 10`). Rounding to 10 kcal reinforces that targets are estimates and keeps every clinical floor exact (`1200`, `1350`, `1500`).

#### Step E — Macronutrient Split & Atwater Conversion [Ref 6, Ref 7, Ref 8]

All percentages sit strictly inside the Institute of Medicine **Acceptable Macronutrient Distribution Ranges (AMDR)** for adults (`10–35%` protein, `45–65%` carbohydrates, `20–35%` fat) [Ref 6], using Atwater general energy factors (`4 kcal/g` protein, `4 kcal/g` carbohydrates, `9 kcal/g` fat) [Ref 7]. Deficit targets raise protein share to `30%` to help preserve lean mass (consistent with active-adult protein guidance [Ref 8]).

| `goal` | Protein (`protein_pct`) | Carbohydrates (`carbs_pct`) | Fat (`fat_pct`) |
| :--- | ---: | ---: | ---: |
| `'lose'` | `30%` | `45%` | `25%` |
| `'maintain'` | `25%` | `50%` | `25%` |
| `'gain'` | `25%` | `50%` | `25%` |

Computed from the rounded `calories_kcal`, each rounded `ROUND_HALF_UP` to the nearest **whole gram (`1 g`)**:

- `protein_g = round_half_up(calories_kcal × protein_pct / 4)`
- `carbs_g = round_half_up(calories_kcal × carbs_pct / 4)`
- `fat_g = round_half_up(calories_kcal × fat_pct / 9)`

**DB bounds invariant (`app.nutrition_targets`):** Across all valid `app.body_data` rows, the minimum calorie output is `1200 kcal` (`75–90 g` P depending on goal, `135–150 g` C, `33 g` F), the maximum calorie output (`350 kg`, `250 cm`, age `18`, `male`, `extra_active`, `gain`) is `9760 kcal` (`610 g` P, `1220 g` C, `271 g` F), and peak protein (`672 g`) occurs at `8960 kcal` under `lose`. Every output fits strictly inside `calories_kcal BETWEEN 500 AND 15000` and `0..2000 g` per macro.

### 2.3 Worked Numerical Examples (Suggested Targets)

All examples assume `today.year = 2026` in the user's profile timezone.

| Case | Inputs (`W`, `H`, `birth_year`, `sex`, `activity`, `goal`) | Age | Exact BMR (`bmr_kcal`) | Exact TDEE (`tdee_kcal`) | Raw Target | Floor Hit | `calories_kcal` | `protein_g` | `carbs_g` | `fat_g` |
| :--- | :--- | ---: | ---: | ---: | ---: | :--- | ---: | ---: | ---: | ---: |
| **1. Male, lose** | `80 kg`, `180 cm`, `1996`, `male`, `moderately_active`, `lose` | 30 | `1780.00` (`1780`) | `2759.00` (`2759`) | `2259.00` | `false` | **2260** | **170** | **254** | **63** |
| **2. Female, maintain** | `62 kg`, `165 cm`, `1992`, `female`, `lightly_active`, `maintain` | 34 | `1320.25` (`1320`) | `1815.34375` (`1815`) | `1815.34375` | `false` | **1820** | **114** | **228** | **51** |
| **3. No sex given, gain** | `70 kg`, `175 cm`, `1998`, `null`, `very_active`, `gain` | 28 | `1575.75` (`1576`) | `2718.16875` (`2718`) | `3018.16875` | `false` | **3020** | **189** | **378** | **84** |
| **4. Female, floor hit** | `50 kg`, `155 cm`, `1976`, `female`, `sedentary`, `lose` | 50 | `1057.75` (`1058`) | `1269.30` (`1269`) | `769.30` | `true` (`1200`) | **1200** | **90** | **135** | **33** |
| **5. Male, floor hit** | `60 kg`, `168 cm`, `1966`, `male`, `sedentary`, `lose` | 60 | `1355.00` (`1355`) | `1626.00` (`1626`) | `1126.00` | `true` (`1500`) | **1500** | **113** | **169** | **42** |
| **6. Prefer not to say, floor hit** | `52 kg`, `160 cm`, `1971`, `prefer_not_to_say`, `sedentary`, `lose` | 55 | `1167.00` (`1167`) | `1400.40` (`1400`) | `900.40` | `true` (`1350`) | **1350** | **101** | **152** | **38** |
| **7a. Under 18 (rejected)** | `65 kg`, `172 cm`, `2009`, `male`, `moderately_active`, `maintain` | 17 | — | — | — | — | `status = "under_18"`, `suggestion = null` | — | — | — |
| **7b. Age 18 (allowed)** | `65 kg`, `172 cm`, `2008`, `male`, `moderately_active`, `maintain` | 18 | `1640.00` (`1640`) | `2542.00` (`2542`) | `2542.00` | `false` | **2540** | **159** | **318** | **71** |
| **8. Missing fields** | `weight_kg = 75.0`, all other fields `null` | — | — | — | — | — | `status = "missing_data"`, `missing_fields = ["height_cm", "birth_year", "activity_level", "goal"]` | — | — | — |

---

## 3. Estimated Calories Burned (`US-0043` `AC-5`, `TASK-0338`)

Workout calorie estimation is computed on request in `apps/api/src/api/services/energy.py` from the session's `duration_seconds`, the set of distinct exercise modalities present in the session (`{"strength"}`, `{"cardio"}`, or `{"strength", "cardio"}`), the session's average `rpe` across all sets with `rpe IS NOT NULL`, and the caller's current `app.body_data.weight_kg`. Estimates are **not** stored (`US-0043` Constraints: changing body weight updates estimates on future reads).

### 3.1 MET Selection from the 2024 Adult Compendium of Physical Activities [Ref 9]

Every base MET value is taken directly from Major Heading `02` (*Conditioning Exercise*) of the **2024 Adult Compendium of Physical Activities** (Herrmann et al., 2024) [Ref 9].

Session average RPE (`avg_rpe`, exact unrounded arithmetic mean of non-null `workout_sets.rpe` values on the `1.0–10.0` scale) maps to three effort bands:

- **Low effort:** `avg_rpe < 6.0`
- **Moderate effort (default when no set has RPE):** `avg_rpe is None` or `6.0 <= avg_rpe < 8.0`
- **High (vigorous) effort:** `avg_rpe >= 8.0`

| Session Modalities | Effort Band (`avg_rpe`) | 2024 Compendium Code | MET | Compendium Activity Description |
| :--- | :--- | :--- | ---: | :--- |
| **Strength only** (`{"strength"}`) | Low (`< 6.0`) | `02054` | `3.5` | Resistance (weight) training, multiple exercises, 8–15 reps at varied resistance |
| **Strength only** (`{"strength"}`) | Moderate / No RPE (`None` or `6.0 to < 8.0`) | `02052` | `5.0` | Resistance (weight) training, squats, deadlift, slow or explosive effort |
| **Strength only** (`{"strength"}`) | High (`>= 8.0`) | `02050` | `6.0` | Resistance (weight lifting – free weight, nautilus or universal-type), power lifting or body building, vigorous effort |
| **Cardio only** (`{"cardio"}`) | Low (`< 6.0`) | `02035` | `5.0` | Circuit training, moderate effort |
| **Cardio only** (`{"cardio"}`) | Moderate / No RPE (`None` or `6.0 to < 8.0`) | `02000` | `7.3` | Aerobic, general |
| **Cardio only** (`{"cardio"}`) | High (`>= 8.0`) | `02062` | `7.8` | Health club exercise, conditioning classes |
| **Mixed** (`{"strength", "cardio"}`) | Low / Moderate or No RPE / High | Mean of the Strength & Cardio METs for that band | `4.25` / `6.15` / `6.90` | `(MET_strength + MET_cardio) / 2` |

`shortcut: mixed sessions average the strength and cardio MET bands 50/50 instead of weighting by per-exercise time because strength sets do not store duration; upgrade trigger: if users report poor estimates on sessions with short cardio warm-ups, weight cardio by min(sum_cardio_seconds, session_duration_seconds) and assign the remainder to strength.`

### 3.2 Formula, Rounding & Missing-Input Rules [Ref 9, Ref 10]

1. **Missing duration or empty modalities:** If `duration_seconds is None` or `duration_seconds <= 0` or `modalities` is empty, return:
   - `estimated_kcal = None`
   - `calories_missing_weight_only = False` (per `US-0043` `AC-5`, without a duration the overview shows nothing — even if weight is also missing).
2. **Missing body weight only:** If `duration_seconds > 0` and `modalities` is non-empty, but `weight_kg is None`, return:
   - `estimated_kcal = None`
   - `calories_missing_weight_only = True` (signals the UI to offer a link to add body weight).
3. **Standard ACSM / Compendium MET-to-kcal equation [Ref 9, Ref 10]:**
   $$\text{duration\_minutes} = \frac{\text{duration\_seconds}}{60}$$
   $$\text{raw\_kcal} = \frac{\text{MET} \times 3.5 \times \text{weight\_kg} \times \text{duration\_minutes}}{200}$$
   (Derived from $1\text{ MET} = 3.5\text{ mL O}_2/\text{kg}/\text{min}$ and $5\text{ kcal}/\text{L O}_2$: $3.5 / 1000 \times 5 = 3.5 / 200$.)
4. **Rounding:** Round `raw_kcal` with `Decimal` `ROUND_HALF_UP` to the **nearest 10 kcal**, with a minimum of `10 kcal` for any positive-duration session (`max(10, round_to_10(raw_kcal))`). Return `estimated_kcal` (`int`) and `calories_missing_weight_only = False`.

### 3.3 Worked Numerical Examples (Calories Burned)

Covers all seven required cases in `TASK-0338` (strength, cardio, both, no RPE, high RPE, no duration, no weight) plus low-RPE and edge cases.

| Case | `weight_kg` | `duration_seconds` (`min`) | `modalities` | `avg_rpe` | Band | MET | Exact `raw_kcal` | `estimated_kcal` | `calories_missing_weight_only` |
| :--- | ---: | ---: | :--- | ---: | :--- | ---: | ---: | ---: | :--- |
| **1. Strength (moderate RPE)** | `75.0` | `2700` (`45`) | `{"strength"}` | `7.0` | Moderate | `5.0` (`02052`) | `295.3125` | **300** | `false` |
| **2. Cardio (moderate RPE)** | `75.0` | `1800` (`30`) | `{"cardio"}` | `7.0` | Moderate | `7.3` (`02000`) | `287.4375` | **290** | `false` |
| **3. Both / mixed (moderate RPE)** | `75.0` | `3600` (`60`) | `{"strength", "cardio"}` | `7.0` | Moderate | `6.15` | `484.3125` | **480** | `false` |
| **4. No RPE (strength)** | `75.0` | `2700` (`45`) | `{"strength"}` | `null` | Moderate | `5.0` (`02052`) | `295.3125` | **300** | `false` |
| **5a. High RPE (strength)** | `75.0` | `2700` (`45`) | `{"strength"}` | `8.5` | High | `6.0` (`02050`) | `354.3750` | **350** | `false` |
| **5b. Low RPE (strength)** | `75.0` | `2700` (`45`) | `{"strength"}` | `5.0` | Low | `3.5` (`02054`) | `206.71875` | **210** | `false` |
| **5c. High RPE (cardio)** | `75.0` | `1800` (`30`) | `{"cardio"}` | `8.5` | High | `7.8` (`02062`) | `307.1250` | **310** | `false` |
| **5d. Low RPE (cardio)** | `75.0` | `1800` (`30`) | `{"cardio"}` | `5.0` | Low | `5.0` (`02035`) | `196.8750` | **200** | `false` |
| **6a. No duration (`null`)** | `75.0` | `null` | `{"strength"}` | `7.0` | — | — | — | `null` | `false` |
| **6b. Zero duration (`0`)** | `75.0` | `0` | `{"strength"}` | `7.0` | — | — | — | `null` | `false` |
| **7. No weight** | `null` | `2700` (`45`) | `{"strength"}` | `7.0` | — | — | — | `null` | `true` |
| **8. Neither duration nor weight** | `null` | `null` | `{"strength"}` | `null` | — | — | — | `null` | `false` |
| **9. Very short (1 min clamp)** | `50.0` | `60` (`1`) | `{"strength"}` | `5.0` | Low | `3.5` (`02054`) | `3.0625` | **10** | `false` |

---

## 4. API & Client Contracts

### 4.1 Body Data Endpoints (`TASK-0330`–`TASK-0332`)

All endpoints authenticate via `AuthenticatedDb` (`401` before acquiring a DB connection) and reject unknown JSON fields (`extra="forbid"`).

| Method & Path | `operation_id` | Behavior |
| :--- | :--- | :--- |
| `GET /v1/me/body` | `getMyBodyData` | Returns `BodyDataResponse`. When the caller has no row, returns all six fields as `null` and `updated_at: null` (`200 OK`, no `404`). |
| `PUT /v1/me/body` | `upsertMyBodyData` | Full replacement of the caller's optional body-data set (`BodyDataWriteRequest`). Any omitted or `null` field clears that column. Rejects out-of-range values, `birth_year > current_year` (in profile timezone, fallback `UTC`), invalid precision (`> 2` decimals for `weight_kg`, `> 1` decimal for `height_cm`), non-strict types, or unknown fields with `422` without echoing submitted values. If all six fields are `null`, deletes any existing row and returns all `null`s (`updated_at: null`); otherwise upserts the row and returns stored values (`200 OK`). Never alters `app.nutrition_targets`. |
| `DELETE /v1/me/body` | `deleteMyBodyData` | Deletes the caller's row from `app.body_data`. Returns `204 No Content` whether a row existed or not. Never alters `app.nutrition_targets`. |

```text
BodyDataWriteRequest (extra="forbid")
  weight_kg: float | null = None        # strict float/int, 20.00..350.00, <= 2 decimal places
  height_cm: float | null = None        # strict float/int, 100.0..250.0, <= 1 decimal place
  birth_year: int | null = None         # strict int, 1900..current_year_in_profile_tz
  sex: "female" | "male" | "prefer_not_to_say" | null = None
  activity_level: "sedentary" | "lightly_active" | "moderately_active" | "very_active" | "extra_active" | null = None
  goal: "lose" | "maintain" | "gain" | null = None

BodyDataResponse
  weight_kg: float | null
  height_cm: float | null
  birth_year: int | null
  sex: "female" | "male" | "prefer_not_to_say" | null
  activity_level: "sedentary" | "lightly_active" | "moderately_active" | "very_active" | "extra_active" | null
  goal: "lose" | "maintain" | "gain" | null
  updated_at: datetime | null
```

### 4.2 Suggested Targets Endpoint (`TASK-0333`)

`GET /v1/nutrition/targets/suggestion` (`operation_id`: `getNutritionTargetsSuggestion`) — read-only; reads `app.body_data` and `app.profiles.timezone` for the caller; never writes `app.nutrition_targets`.

```text
NutritionTargetsSuggestionResponse
  status: "available" | "missing_data" | "under_18"
  missing_fields: list["weight_kg" | "height_cm" | "birth_year" | "activity_level" | "goal"]
  suggestion: SuggestedNutritionTargets | null

SuggestedNutritionTargets
  calories_kcal: int               # rounded to nearest 10 kcal; always 1200..9760 (within 500..15000)
  protein_g: float                 # whole gram; within 0..2000
  carbs_g: float                   # whole gram; within 0..2000
  fat_g: float                     # whole gram; within 0..2000
  bmr_kcal: int                    # rounded to nearest 1 kcal
  tdee_kcal: int                   # rounded to nearest 1 kcal
  activity_level: ActivityLevel
  activity_multiplier: float       # 1.2 | 1.375 | 1.55 | 1.725 | 1.9
  goal: BodyGoal
  goal_delta_kcal: int             # -500 | 0 | 300
  protein_pct: int                 # 30 | 25
  carbs_pct: int                   # 45 | 50
  fat_pct: int                     # 25
  sex_averaged: bool
  calorie_floor_applied: bool
  calorie_floor_kcal: int          # 1200 | 1350 | 1500
```

### 4.3 Session Detail Addition (`TASK-0338`)

Additive fields on `WorkoutSessionDetailResponse` (populated consistently across read, create, update, and duplicate responses):

- `estimated_kcal: int | None = None`
- `calories_missing_weight_only: bool = False`

Defaults ensure existing mobile and API test fixtures keep compiling when `@elumia/api-client` is regenerated per [packages/api-client/README.md](../../../packages/api-client/README.md).

### 4.4 Mobile Unit Conversion Rules (`TASK-0334`)

Weight and height follow `profiles.unit_system` on display and input, and are sent/stored in canonical `kg` and `cm`:

- **Weight:** Reuse `KG_TO_LB = 2.2046226218` and `parseDecimalInput` (accepting `,` and `.`) from `apps/mobile/src/features/workouts/units.ts`.
  - Metric: `20.00–350.00 kg` (stored to 2 decimals).
  - Imperial: `44.1–771.6 lb` (1 decimal displayed, converted via `round(lb / KG_TO_LB, 2)` -> `kg`, and `round(kg * KG_TO_LB, 1)` -> `lb`; verified zero round-trip drift across all `44.1..771.6 lb`).
- **Height:** Use exact international inch `CM_PER_INCH = 2.54` (`12 in = 1 ft`).
  - Metric: `100.0–250.0 cm` (stored to 1 decimal).
  - Imperial: feet + inches (`39.4–98.4 in`, e.g. `3 ft 4 in` to `8 ft 2 in` in whole inches; converted via `round((ft * 12 + in) * 2.54, 1)` -> `cm`, and `round(cm / 2.54, 1)` -> total inches; verified zero round-trip drift across all `39.4..98.4 in`).

---

## 5. Required UI Copy Elements

Downstream mobile screens (`TASK-0334`, `TASK-0335`, `TASK-0336`, `TASK-0344`) must communicate the following facts clearly in plain English (exact phrasing may adapt to First Light layout while preserving every meaning and accessibility requirement):

| Screen / Task | Required Element | What the Copy Must Say |
| :--- | :--- | :--- |
| **Body Data (`TASK-0334`)** | Privacy & purpose (`AC-3`) | State that body data is private (visible only to the user, never shared or returned elsewhere) and used only to suggest daily nutrition targets and estimate workout calories burned. |
| **Body Data (`TASK-0334`)** | Optionality & consent (`AC-1`, `AC-7`) | State that every field is optional, can be cleared at any time, and saving changes does not modify existing nutrition targets. |
| **Body Data (`TASK-0334`)** | Activity level note | State that activity level already includes regular workouts (workout calorie estimates are never added to daily targets). |
| **Body Data (`TASK-0334`)** | Sex selector (`AC-1`) | Offer `Female`, `Male`, and `Prefer not to say`, plus the ability to leave it empty/cleared. |
| **Body Data Delete (`TASK-0335`)** | Confirmation dialog (`AC-4`) | Shown only when at least one value is saved. Confirm that deleting removes all body data in one step and leaves saved nutrition targets untouched. |
| **Suggested Targets (`TASK-0336`)** | Calculation explanation (`AC-5`) | Show the four proposed targets (`kcal`, protein, carbs, fat) and explain the steps: BMR (Mifflin-St Jeor) × activity factor = TDEE, goal adjustment, and macro split percentages. |
| **Suggested Targets (`TASK-0336`)** | Missing-sex disclosure (`AC-5`) | When `sex_averaged` is `true`, explicitly state that because sex was not provided (`Prefer not to say` or empty), the mean of the male and female formulas was used. |
| **Suggested Targets (`TASK-0336`)** | Calorie floor disclosure | When `calorie_floor_applied` is `true`, state that the target was raised to the minimum daily floor (`1,200`, `1,350`, or `1,500 kcal`). |
| **Suggested Targets (`TASK-0336`)** | Estimate & not medical advice (`AC-8`) | Explicitly state that suggested targets are an **estimate** and **not medical advice**, and recommend consulting a healthcare professional or dietitian for medical or individualized needs. |
| **Suggested Targets (`TASK-0336`)** | Apply without saving (`AC-7`) | Make clear that pressing `Apply` fills the target inputs without saving until the user taps `Save`. |
| **Suggested Targets (`TASK-0336`)** | Missing fields (`AC-6`) | List each missing required field by name (`Weight`, `Height`, `Birth year`, `Activity level`, `Goal`) and provide a link/button to `/(app)/profile/body`. |
| **Suggested Targets (`TASK-0336`)** | Under-18 notice (`AC-8`) | When `status === "under_18"`, show no calorie or macro numbers and state that suggested targets are not available for users under 18 (and are not medical advice). |
| **Session Report (`TASK-0344`)** | Calories burned estimate (`US-0043` `AC-5`) | Display `≈ <estimated_kcal> kcal` together with the word `estimate` (e.g., `≈ 300 kcal · estimate`), and include both the approximate value and `estimate` in the screen-reader accessibility label. |
| **Session Report (`TASK-0344`)** | Missing weight prompt (`US-0043` `AC-5`) | When `calories_missing_weight_only` is `true`, offer to add body weight with a direct link to `/(app)/profile/body`. When duration is missing (`estimated_kcal === null` and `calories_missing_weight_only === false`), render nothing. |

---

## 6. Sources & Citations

Every numerical constant in Sections 2 and 3 traces to a verifiable reference:

1. **[Ref 1] Mifflin-St Jeor BMR equation (`10W + 6.25H − 5A + 5 / −161`):**
   Mifflin, M. D., St Jeor, S. T., Hill, L. A., Scott, B. J., Daugherty, S. A., & Koh, Y. O. (1990). *A new predictive equation for resting energy expenditure in healthy individuals*. The American Journal of Clinical Nutrition, 51(2), 241–247. DOI: `10.1093/ajcn/51.2.241`.
2. **[Ref 2] Activity level multipliers (`1.2`, `1.375`, `1.55`, `1.725`, `1.9`):**
   Standard five-tier Harris-Benedict / Katch-McArdle clinical dietetic activity factors used with Mifflin-St Jeor, aligned with the adult Physical Activity Level (PAL) bands in Institute of Medicine (2005) [Ref 6] (`1.0–1.39` sedentary, `1.4–1.59` low active, `1.6–1.89` active, `1.9–2.5` very active) and Joint FAO/WHO/UNU Expert Consultation (2004), *Human energy requirements*, FAO Food and Nutrition Technical Report Series No. 1, Rome, Table 5.3 (`1.40–1.69` sedentary or light activity, `1.70–1.99` active or moderately active, `2.00–2.40` vigorous).
3. **[Ref 3] Weight-loss deficit (`−500 kcal/day`) & sex-specific clinical calorie floors (`1200` / `1500 kcal/day`):**
   Jensen, M. D., Ryan, D. H., Apovian, C. M., et al. (2014). *2013 AHA/ACC/TOS Guideline for the Management of Overweight and Obesity in Adults*. Circulation, 129(25 Suppl 2), S102–S138. DOI: `10.1161/01.cir.0000437739.71477.ee` (recommends a `500–750 kcal/day` energy deficit and standard low-calorie ranges starting at `1,200 kcal/day` for women and `1,500 kcal/day` for men).
4. **[Ref 4] Conservative weight-gain surplus (`+300 kcal/day`):**
   Slater, G. J., Dieter, B. P., Marsh, D. J., Helms, E. R., Shaw, G., & Iraki, J. (2019). *Is an Energy Surplus Required to Maximize Skeletal Muscle Hypertrophy Associated With Resistance Training?* Frontiers in Nutrition, 6, 131. DOI: `10.3389/fnut.2019.00131` (recommends a conservative daily energy surplus of ~`1,500–2,000 kJ/day`, i.e., ~`360–480 kcal/day`; `+300 kcal/day` is chosen as a conservative rounded surplus just below that range to support hypertrophy while limiting excess fat accumulation).
5. **[Ref 5] Clinical calorie floor nutrient-adequacy rationale (`1200` / `1500 kcal/day`):**
   Academy of Nutrition and Dietetics — Adult Weight Management Evidence-Based Nutrition Practice Guideline (cautions against unsupervised intakes below `1,200 kcal/day` due to nutrient inadequacy risk) and Harvard Health Publishing clinical guidance (`1,200 kcal/day` women, `1,500 kcal/day` men without medical supervision).
6. **[Ref 6] Acceptable Macronutrient Distribution Ranges (`10–35%` protein, `45–65%` carbohydrates, `20–35%` fat):**
   Institute of Medicine (2005). *Dietary Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein, and Amino Acids*. Washington, DC: The National Academies Press.
7. **[Ref 7] Atwater general energy conversion factors (`4 kcal/g` protein, `4 kcal/g` carbohydrate, `9 kcal/g` fat):**
   Food and Agriculture Organization of the United Nations (FAO) (2003). *Food energy — methods of analysis and conversion factors*. FAO Food and Nutrition Paper No. 77, Rome. ISBN `92-5-105014-7`.
8. **[Ref 8] Higher protein allocation for exercising adults / lean-mass retention (`30%` in deficit, `25%` in maintain/gain):**
   Jäger, R., Kerksick, C. M., Campbell, B. I., et al. (2017). *International Society of Sports Nutrition Position Stand: protein and exercise*. Journal of the International Society of Sports Nutrition, 14, 20. DOI: `10.1186/s12970-017-0177-8` (`1.4–2.0 g/kg/day` for most exercising individuals).
9. **[Ref 9] 2024 Adult Compendium of Physical Activities MET codes (`02054` = 3.5, `02052` = 5.0, `02050` = 6.0, `02035` = 5.0, `02000` = 7.3, `02062` = 7.8):**
   Herrmann, S. D., Willis, E. A., Ainsworth, B. E., Barreira, T. V., Hastert, M., Kracht, C. L., Schuna, J. M., Jr., Cai, Z., Quan, M., Tudor-Locke, C., Whitt-Glover, M. C., & Jacobs, D. R., Jr. (2024). *2024 Adult Compendium of Physical Activities: A third update of the energy costs of human activities*. Journal of Sport and Health Science, 13(1), 6–12. DOI: `10.1016/j.jshs.2023.10.010` (online reference: https://pacompendium.com).
10. **[Ref 10] Standardized MET-to-kcal conversion (`MET × 3.5 × weight_kg × minutes / 200`):**
    Herrmann et al. (2024) [Ref 9] and American College of Sports Medicine (ACSM), *ACSM's Guidelines for Exercise Testing and Prescription* (standard resting oxygen uptake $1\text{ MET} = 3.5\text{ mL O}_2/\text{kg}/\text{min}$ and energy equivalent $5\text{ kcal}/\text{L O}_2$).

---

## 7. Risks, Rollback & Approval Checklist

| Risk | Mitigation |
| :--- | :--- |
| Health-data leakage in `422` validation details or server logs | Strip Pydantic `input` fields on `/v1/me/body` validation errors; log only PostgreSQL `SQLSTATE` on DB failures; return raw body fields only from `/v1/me/body`. |
| Users mistake estimates for medical prescriptions or double-count workout calories | Explicit "estimate / not medical advice" disclaimers (`AC-8`), `≈ ... kcal · estimate` labeling (`US-0043` `AC-5`), activity-level disclosure, and zero automatic target mutation (`AC-7`). |
| Under-18 users receiving inappropriate calorie deficits | Hard server-side gate (`age_years < 18` -> `status = "under_18"`, `suggestion = null`) evaluated before missing-field checks. |
| Schema rollback | Revert client/API changes, then run `DROP TABLE app.body_data;`. Drops only body data; profiles, workouts, and nutrition targets remain untouched. |

### Open Items for User Approval (Required Before `TASK-0329`)

- [ ] Approve the `app.body_data` schema, column ranges, enum values, grants, and `FORCE RLS` policies (Section 1).
- [ ] Approve the suggested-target equations: Mifflin-St Jeor, activity multipliers (`1.2`–`1.9`), goal adjustments (`−500` / `0` / `+300 kcal`), clinical floors (`1200` / `1350` / `1500 kcal`), AMDR macro splits (`30/45/25` for `lose`, `25/50/25` for `maintain`/`gain`), and `10 kcal` / `1 g` rounding (Section 2).
- [ ] Approve the 2024 Compendium MET table (`02054`/`02052`/`02050` for strength, `02035`/`02000`/`02062` for cardio, 50/50 blend for mixed), RPE bands (`< 6.0`, `6.0 to < 8.0` or omitted, `>= 8.0`), and `10 kcal` rounding (Section 3).
