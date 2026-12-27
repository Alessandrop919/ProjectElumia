# ProjectElumia US-0024 Technical Design: Exercise Insights

> **Note (Extended):** [US-0008](../../requirements/user-stories/US-0008-exercise-trend.md) adds a trend chart between the summary and the personal records of Section 4.2, fed by `listExerciseHistory` with `limit=8`. API contracts are unchanged.

- **Author:** Alessandro Petrini
- **Status:** Approved
- **Date:** 2026-12-20
- **Related Story:** [US-0024: Exercise Insights](../../requirements/user-stories/US-0024-exercise-insights.md)
- **Related Specs & ADRs:** [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Section 3.9), [US-0004 design](us-0004-workouts-core.md) (`Approved`), [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`)

---

## Overview

`US-0024` adds a read-only Exercise Insights page for each standard or custom exercise: a summary of best values, an estimated one-rep max (e1RM) for strength exercises, the personal record timeline, and the session history newest first.

The design adds two read-only API operations and one mobile route, and makes exercises tappable in three existing screens. It adds no table, column, index, migration, RLS policy, dependency, or infrastructure.

## The Problem

All the data already exists in `app.workout_sets`, but three parts need care:

1. **One personal record rule.** `US-0004` marks a single all-time winning set per exercise (`_SELECT_PR_WINNERS_SQL` in `routers/workouts.py`). The timeline needs every session that set a *new* record at the time it was performed. Both must agree: the last timeline event must be the session holding today's `[pr: ★]` set.
2. **History depends on all earlier sessions.** Whether a session on page 3 was a record event depends on every session before it, so a history page cannot be computed from its own rows alone.
3. **The e1RM must never be invented.** Sets outside `1..12` repetitions or without a positive weight have no e1RM, and a single repetition equals its weight (Epley alone would give `weight × 1.033`).

## Goals

- Satisfy `AC-1` to `AC-12` of `US-0024`.
- Reuse the `US-0004` ranking exactly, and keep existing `[pr: ★]` badges and the Weekly Workout Summary unchanged.
- Keep isolation in PostgreSQL as well as in the API (every set query filters on the caller; the exercise lookup relies on the `exercises_select_catalog_or_own` policy; all queries run under RLS), with no new policy.

## Non-Goals

Everything listed as *Out of Scope* in the story. In addition, this design shows no e1RM per set: `AC-3` and `AC-4` ask only for the best e1RM.

## Approved Decisions

Approved by the user on 2026-12-20. `D1` to `D3` resolve the open points of the story.

| # | Question | Decision | Reason and consequence |
| :--- | :--- | :--- | :--- |
| **D1** | One endpoint or two? (story open point) | **Two:** `getExerciseInsights` (summary and record timeline) and `listExerciseHistory` (paginated) | The summary is fetched once per visit; `Load more` fetches history pages without recomputing the summary payload. |
| **D2** | Every set or the best set plus a count? (story open point) | **Every set**, with the best set flagged | Matches `AC-6` as written. A session holds at most 200 sets, so a page stays bounded. |
| **D3** | Is the catalog an entry point? (story open point, and a conflict with Section 3.9 of the brief) | **Yes:** session detail, History cards, and the exercise catalog | Matches `AC-8`. Section 3.9 of the brief is aligned in the same change. |
| **D4** | How is a personal record event defined? | **A session whose best set beats the `US-0004` winner of all earlier sessions** (Section 2.3) | Ties are resolved exactly as `US-0004` resolves them, so the last event always holds the current `[pr: ★]` set. |
| **D5** | Is a schema or index change needed? | **No** | `workout_sets_user_exercise_idx (user_id, exercise_id)` already serves every query. |

## Architectural Decision Assessment (No New ADR Required)

- **ADR-0001:** both operations run through the existing `AuthenticatedDb` dependency (`SET LOCAL ROLE authenticated`, JWT claims in the transaction). They only read tables that already have `FORCE ROW LEVEL SECURITY`.
- **ADR-0002:** the client uses an Expo Router route and the generated `@elumia/api-client`. No package or storage primitive is added.

## Critical User Journeys

| CUJ | Given | When | Then |
| :--- | :--- | :--- | :--- |
| **1. From a session** | A saved session with Bench Press | The user taps the Bench Press block | Insights show sessions, best values, best e1RM, records, and history. |
| **2. From History or the catalog** | A History card or a catalog row | The user taps an exercise | The same page opens, for a standard or a custom exercise. |
| **3. Never logged** | A catalog exercise never used | The user opens it | "No sessions with this exercise yet". |
| **4. Back to a session** | A history entry or record event | The user taps it | The session detail opens. |
| **5. Freshness** | Insights are open | The user edits a session and returns | The values reflect the edit. |

---

## System Data Flow

```mermaid
sequenceDiagram
    participant U as User
    participant M as Mobile insights screen
    participant A as FastAPI
    participant D as PostgreSQL (RLS)
    U->>M: Tap exercise (session, History, catalog)
    par on focus
        M->>A: GET /v1/exercises/{id}/insights
        A->>D: Exercise row, all its sets with session dates
        A-->>M: Summary, e1RM, record timeline
    and
        M->>A: GET /v1/exercises/{id}/history?limit=20&offset=0
        A->>D: Same read
        A-->>M: Page of sessions with sets, best set, record flag
    end
    U->>M: Load more
    M->>A: GET .../history?limit=20&offset=20
```

---

## 1. Database Layer (`supabase/`)

No change. The queries read `app.exercises`, `app.workout_sessions`, and `app.workout_sets`, whose `SELECT` policies already restrict rows to the caller (and, for exercises, to catalog rows plus the caller's own). External Activities live in the health archive tables and never appear in `app.workout_sets`, so `AC-2` holds by construction.

---

## 2. Backend API (`apps/api/`)

### 2.1 Endpoints

New router `routers/exercise_insights.py` (tag `exercises`) and schemas `schemas/exercise_insights.py`, registered in `main.py` after the exercises router.

| Method and path | `operation_id` | Success | Specific errors |
| :--- | :--- | :--- | :--- |
| `GET /v1/exercises/{exercise_id}/insights` | `getExerciseInsights` | `200` | `404 not_found` |
| `GET /v1/exercises/{exercise_id}/history` | `listExerciseHistory` | `200` | `404 not_found` |

- `exercise_id` is a `UUID` path parameter; a malformed value returns the existing `422` envelope.
- `listExerciseHistory` takes `limit` (`1..100`, default `20`) and `offset` (`0..9223372036854775807`, default `0`), the same bounds as `listWorkouts`.
- Both first run `SELECT id, slug, name, modality, muscle_group, equipment, user_id FROM app.exercises WHERE id = %s`. Under RLS another user's custom exercise returns no row, so both operations raise `NotFoundError`, as for a nonexistent id (`AC-1`).
- An exercise that exists but was never logged returns `200` with `session_count = 0` and empty lists (`AC-9`).

### 2.2 Shared read

Both operations load every set of the exercise once:

```sql
SELECT ws.id, ws.session_id, s.title, s.performed_at,
       ws.entry_order, ws.set_number, ws.reps, ws.weight_kg,
       ws.duration_seconds, ws.distance_km, ws.rpe
FROM app.workout_sets ws
JOIN app.workout_sessions s ON s.id = ws.session_id AND s.user_id = ws.user_id
WHERE ws.exercise_id = %s AND ws.user_id = %s
ORDER BY s.performed_at ASC, s.id ASC, ws.entry_order ASC, ws.set_number ASC, ws.id ASC
```

The `ws.user_id` filter uses the authenticated user's id; RLS applies the same condition. Ordering by session first keeps each session's sets together even when two sessions share `performed_at`. The rest is computed in Python with `Decimal`, then converted to `float` in the response, as `routers/workouts.py` does.

`shortcut: every request reads all sets of one exercise for one user (about 2,000 rows for three sessions a week over five years with five sets each), upgrade to SQL window functions and SQL pagination if p95 latency of either operation exceeds 300 ms or a user exceeds 10,000 sets for one exercise.`

### 2.3 Ranking, best set, and record events

A single function returns the `US-0004` sort key of a set, mirroring `_SELECT_PR_WINNERS_SQL` term by term (lower key ranks first):

| Modality | Key |
| :--- | :--- |
| Strength | `(weight is null, -weight, -reps, performed_at, entry_order, set_number, id)`, where a weight of `0` counts as `null` |
| Cardio | `(distance is null, -distance, duration if distance else -duration, performed_at, entry_order, set_number, id)`, where a distance of `0` counts as `null` |

`null` repetitions or durations sort last within their term, as in SQL `ASC`.

- **Best set (`AC-6`):** the set with the lowest key within one session. Every session has exactly one.
- **Record events (`D4`, `AC-7`):** walk the sessions in the order of the shared read (`performed_at`, then session id) and keep the lowest key seen so far. A session is a record event when its best set has a lower key than the running minimum; its `record_set` is that best set, which becomes the new minimum. The first session is always an event. `record_events` lists events in walk order, one per session.
- **Consistency:** keys are compared in full, tie-breakers included, so the final minimum is the set with the lowest key overall, which is the set `_SELECT_PR_WINNERS_SQL` returns. Once that set is reached nothing lowers the minimum again, so the last event is always the session holding it. A test asserts this on fixtures with ties, zero weights, bodyweight sets, and two sessions sharing `performed_at` whose sets interleave by `entry_order` (Section 6).
- **Modality source:** the key uses `app.exercises.modality`, while the SQL reads `ws.modality`. They are equivalent because `PUT /v1/exercises/{id}` refuses a modality change while the exercise is in use; do not switch one to the other without keeping that guarantee.

Example (strength, newest last):

| Session | Sets | Best set | Event |
| :--- | :--- | :--- | :--- |
| Jan 1 | `80×8`, `85×5` | `85×5` | Yes (first) |
| Jan 8 | `85×5`, `85×4` | `85×5` (first) | No: equal is not better |
| Jan 15 | `85×6` | `85×6` | Yes |
| Jan 22 | `90×3` | `90×3` | Yes |

One exception to "equal is not better" follows from the `US-0004` tie-breakers: when two sessions share `performed_at` and an equal best value, the later one in walk order is also an event if its best set has a smaller `entry_order` (or `set_number`, or `id`), because `US-0004` makes that set the winner.

### 2.4 Summary values

| Field | Strength | Cardio |
| :--- | :--- | :--- |
| `session_count`, `first_performed_at`, `last_performed_at` | Distinct sessions; `null` dates when none | Same |
| `heaviest_weight_kg` | Max `weight_kg > 0`, else `null` | — |
| `max_reps` | Max `reps` over all sets, weighted or not | — |
| `best_e1rm_kg` | Max e1RM over eligible sets, else `null` | — |
| `longest_distance_km` | — | Max `distance_km > 0`, else `null` |
| `longest_duration_seconds` | — | Max `duration_seconds`, else `null` |
| `best_pace_seconds_per_km` | — | Min `duration_seconds / distance_km` over sets with both `> 0`, else `null` |

- **e1RM (`AC-4`):** only for `weight_kg > 0` and `1 <= reps <= 12`. `reps = 1` gives `weight_kg`; otherwise `weight_kg × (1 + reps / 30)`. Computed with `Decimal` and rounded half-up to `0.01` kg. Pace is rounded half-up to `0.1` s/km.
- The modality block follows `app.exercises.modality`. Stored set modalities always match it, because a modality change is refused while the exercise is in use.
- A bodyweight exercise logged without weights has `heaviest_weight_kg` and `best_e1rm_kg` equal to `null` and reports `max_reps` only (`AC-3`).

### 2.5 Response schemas

All models use `extra="forbid"` like existing responses.

```text
ExerciseInsightsResponse
  exercise: id, slug, name, modality, muscle_group, equipment, is_custom
  session_count: int
  first_performed_at, last_performed_at: datetime | null
  strength: StrengthInsights | null       # set when modality = strength
    heaviest_weight_kg, max_reps, best_e1rm_kg   (each nullable)
  cardio: CardioInsights | null           # set when modality = cardio
    longest_distance_km, longest_duration_seconds, best_pace_seconds_per_km  (each nullable)
  record_events[]: oldest first
    session_id, session_title, performed_at,
    record_set: ExerciseHistorySet

ExerciseHistoryResponse
  items[]: newest first (performed_at DESC, session id DESC)
    session_id, session_title, performed_at, is_record_event: bool,
    sets[]: ExerciseHistorySet, in entry_order then set_number
  total, limit, offset, has_more        # as WorkoutSessionListResponse

ExerciseHistorySet
  set_id, entry_order, set_number, reps, weight_kg,
  duration_seconds, distance_km, rpe, is_best: bool
```

- `record_events` is unpaginated: a new record cannot occur more often than once per session, and in practice it grows far slower. The shortcut in Section 2.2 covers its size.
- When an exercise appears in several blocks of one session, all its sets are listed and `entry_order` tells the blocks apart.

### 2.6 What does not change

`routers/workouts.py`, `routers/exercises.py`, and the existing schemas are untouched, so `[pr: ★]`, session responses, and the Weekly Workout Summary keep their behavior (`AC-12`).

---

## 3. Shared Client (`packages/api-client/`)

Export OpenAPI, regenerate, and build, as described in the [package contract](../../../packages/api-client/README.md). The change is additive.

---

## 4. Mobile and Web Client (`apps/mobile/`)

### 4.1 Route

`src/app/(app)/workouts/insights/[exerciseId].tsx`, inside the existing `Workouts` stack.

- The dock stays visible: the screen has no sticky footer, and its leaf `[exerciseId]` is not in the hide list in `src/app/(app)/_layout.tsx`.
- `open-history.ts` adds the stack route name `'insights/[exerciseId]'` (the same string style as `'templates/[id]/index'`) to the screens that can be dismissed, because it holds no draft.
- Back uses `router.back()`, or replaces with `/(app)/workouts` when there is no history (Web deep link), as the catalog does.

### 4.2 Screen

The screen body lives in `features/workouts/ExerciseInsightsView.tsx`; the route file only reads the parameter.

1. **Header:** back button, thumbnail (`ExerciseArtworkThumbnail`), exercise name, muscle group and equipment labels.
2. **Summary card** (`ObservatoryCard`): sessions, first and last date, then the modality's values from Section 2.4. Strength shows `Heaviest`, `Most reps`, and `Est. 1RM`; cardio shows `Longest distance`, `Longest duration`, and `Best pace`. A `null` value shows `—`; no e1RM is shown when it is `null` (`AC-4`).
3. **Personal records:** one row per event, oldest first: date, record value, amber `★` (`brandAmber`, as in `DESIGN_SYSTEM.md`). Each row opens the session (`AC-10`).
4. **History:** one card per session, newest first: date, title, `[pr: ★]` tag when `is_record_event`, every set, the best set marked `BEST` in `inkPrimary` with the others in `inkSecondary`. The card opens the session. `Load more` appends the next 20.

Values follow `profiles.unit_system` through `units.ts`: `formatWeight` and `formatDistance` exist, and a new `formatPace(secondsPerKm, unitSystem)` returns `m:ss /km` or `m:ss /mi`. Record values read `100 kg × 5`, `12 reps`, `5.00 km · 25:00`, or `25:00`.

### 4.3 States (`AC-9`)

| State | Display |
| :--- | :--- |
| Loading | Spinner, as in History |
| Empty (`session_count = 0`) | Header plus "No sessions with this exercise yet" |
| Error | `ErrorBanner` with `Retry`, which refetches both calls |
| `404` | "This exercise is no longer available" and a back button |
| `Load more` error | `ErrorBanner` under the list; loaded pages stay |

### 4.4 Freshness (`AC-11`)

The screen loads on focus with `useFocusEffect`, resetting pagination, so returning from a session edit, duplicate, or delete shows current values. Nothing is cached between visits.

### 4.5 Entry points (`AC-8`)

| Screen | Tappable element | Notes |
| :--- | :--- | :--- |
| Session detail (`workouts/[id].tsx`) | The header of each exercise block | Read mode only; in edit mode the block is not a link. |
| History card (`HistoryPanel.tsx`) | Each exercise row | Today the whole card body is one `Pressable`. It is split: the session `Pressable` keeps the header, meta, and chart, with the label from `describeSession` (which drops the exercise list), and each exercise row becomes a sibling link below it, never nested inside it, so screen readers reach every link. |
| Catalog (`workouts/exercises.tsx`) | The main part of each row (thumbnail and text) | `Edit` and `Delete` keep their own presses. |

Each link uses `router.push('/(app)/workouts/insights/<id>')`, `accessibilityRole="link"`, and the label `Open insights for <name>`. Opening a session from insights pushes `/(app)/workouts/<id>`; a stack of alternating insights and sessions is accepted, and Back unwinds it.

---

## 5. Alternatives Considered

| Alternative | Reason for rejection |
| :--- | :--- |
| One endpoint with summary and first page | Rejected by `D1`. |
| Best set plus a set count | Rejected by `D2`; contradicts `AC-6`. |
| Record events from the `US-0004` winner only | Shows one event, not a timeline. |
| Window functions in SQL now | Duplicates the ranking in a second, harder-to-test form; kept as the upgrade path in Section 2.2. |
| Store record events or e1RM | Needs a table, which the story forbids, and becomes wrong when sessions change. |
| Compute insights on the client | Needs every session of the user, page by page. |

---

## 6. Verification Plan

Run every check required by the impacted areas and [DEFINITION_OF_DONE.md](../../delivery/DEFINITION_OF_DONE.md). `pgTAP` is not configured, so isolation is tested through `apps/api/tests/test_rls_integration.py`, which needs the local Supabase stack.

| Area | Cases to cover | Criteria |
| :--- | :--- | :--- |
| **RLS integration** | Two users logging the same catalog exercise see only their own sessions; another user's custom exercise returns `404` on both operations; an External Activity changes no count | `AC-1`, `AC-2` |
| **API** | Strength summary with weighted and bodyweight sets; e1RM at `reps` `1`, `12`, `13`, and weight `0`; cardio summary with distance only, duration only, and both | `AC-3`–`AC-5` |
| **API** | Best set and record events with ties, equal repeats, zero weights, and two sessions sharing `performed_at`; last event holds the set marked `is_pr` by `getWorkout` | `AC-6`, `AC-7`, `D4` |
| **API** | Pagination bounds and `has_more`; repeated exercise in one session; never-logged exercise; malformed id `422` | `AC-6`, `AC-9` |
| **Mobile** | Loading, empty, error with retry, `404`, `Load more`; metric and imperial values; no e1RM when `null` | `AC-3`–`AC-5`, `AC-9` |
| **Mobile** | Each entry point opens insights (session detail in read mode only); History card rows are separate accessible links outside the session pressable, and the card still opens the session; history entry and record event open the session; refocus refetches | `AC-8`, `AC-10`, `AC-11` |
| **Mobile** | `History` from `Home` with insights above the index, asserting the real router as in `history-navigation.test.tsx`; dock visible on insights | `AC-8` |
| **Contract** | OpenAPI drift check, client build, existing workout and summary tests unchanged | `AC-12` |

Manual check on Web and one native platform: CUJs 1 to 5, in metric and imperial units.

## 7. Delivery Order

Expected task sequence, each step depending on the previous one:

1. API: router, schemas, ranking, and API tests.
2. API: RLS integration tests.
3. OpenAPI export and client build.
4. Mobile: insights route, view, `formatPace`, and states.
5. Mobile: entry points, `open-history.ts`, and navigation tests.
6. `README.md` contracts and `docs/INDEX.md`.
