# US-0028: Weekly Observatory Briefing — Alignment Index

> **Note (Partially Superseded):** The content and layout of `Home` in AC-9 are replaced by [US-0030](US-0030-first-light-home.md). The look of the `Weekly Briefing` screen and of the target editor in AC-10 and AC-11 is replaced by [US-0031](US-0031-first-light-weekly-briefing.md), which shows the details of one selected day instead of a list of seven. Data, rules, and endpoints are unchanged.

- **ID:** `US-0028`
- **Tracking Issue:** `#188`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `Medium`
- **Impacted Areas:** `supabase, api, api-client, mobile, docs`
- **Origin / Product Vision:** [docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section 3.10 (*Cross-Domain Observatory: Weekly Observatory Briefing*) and Section 3.4 (*Authenticated `Home` screen*)
- **Related Designs / ADRs:** [us-0028-weekly-observatory-briefing.md](../../designs/features/us-0028-weekly-observatory-briefing.md) (`Approved`), [us-0004-workouts-core.md](../../designs/features/us-0004-workouts-core.md) (`Approved`), [us-0019-full-health-data-archive.md](../../designs/features/us-0019-full-health-data-archive.md) (`Approved`), [us-0020-nutrition-core.md](../../designs/features/us-0020-nutrition-core.md) (`Approved`), [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) (`Approved`), [ADR-0001](../../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md) (`Accepted`), [ADR-0002](../../architecture/adr/ADR-0002-session-persistence-web-client-contract.md) (`Accepted`), [ADR-0003](../../architecture/adr/ADR-0003-health-data-archive-source-rules-consent-upload.md) (`Accepted`)

## Statement

**As an** authenticated ProjectElumia user tracking workouts, nutrition, and (optionally) Samsung Health watch metrics
**I want** a unified Weekly Observatory Briefing with a transparent `0–100` Alignment Score, pillar breakdowns, and day-by-day drill-downs accessible directly from the top of `Home`
**So that** I can immediately see how well my training, fueling, and recovery align each week without cross-checking three separate tabs

## Context

ProjectElumia persists three personal performance pillars in isolated `app.*` tables: structured Elumia workouts (`US-0004`), daily calorie/macronutrient nutrition logs against manual targets (`US-0020`), and archived Samsung Health records including sleep, HRV, and daily steps (`US-0019`, later also fed by `US-0018`). Today, each pillar is viewed in isolation.

`US-0028` introduces a deterministic, backend-computed **Weekly Observatory Briefing** anchored by a transparent **Weekly Alignment Index (`0–100`)** and three pillar scores (**Training `40%`**, **Nutrition `35%`**, **Recovery `25%`**). It elevates `Home` into a true Observatory by placing a spacious `Weekly Alignment` hero card at the top of `Home` and retiring the redundant `Account & Preferences` summary card on `Home` (full preferences remain in `Profile`, reachable from a compact header shortcut).

**Terms**

- **ISO week:** Monday `00:00` through Sunday `23:59:59` in the user's `app.profiles.timezone` (matching `US-0004` Weekly Workout Summary).
- **Elapsed days (for a week):** All 7 days for a completed past week; for the current week, completed days prior to today (plus today once the user has logged nutrition or completed a workout, without penalizing an incomplete current day). Future days are always excluded.
- **Active pillar:** A pillar that has sufficient data in the selected week to compute a score (`0..100`). A pillar with no data returns `null` (`N/A`), and the composite score re-normalizes across the remaining active pillars.

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

### Data, Isolation, and Target Configuration

1. **AC-1 (Isolation):** Given two authenticated users, when either requests a Weekly Observatory Briefing or updates briefing targets, then only that user's own workouts, nutrition entries, nutrition targets, health records, and profile targets are read or modified, enforced by FastAPI JWT verification and PostgreSQL `FORCE ROW LEVEL SECURITY`.
2. **AC-2 (ISO week boundaries & time handling):** Given a user's `profiles.timezone` and a requested week (defaulting to the current ISO week), when the briefing is computed, then Elumia workouts and nutrition days use Monday–Sunday boundaries in `profiles.timezone`, Samsung Health records map to calendar days following `US-0019` / `ADR-0003` time rules, future days never affect any score, and the current in-progress day is clearly flagged without penalizing incomplete nutrition or step totals.
3. **AC-3 (Configurable briefing targets):** Given an authenticated user, when they inspect or update their profile or briefing target settings, then `weekly_workout_target` (default `4`, integer `1..14`) and `daily_step_target` (default `8000`, integer `1000..50000`) persist on `app.profiles`, validate bounds with `422` on invalid input, and immediately govern subsequent Weekly Briefing calculations.

### Pillar Scoring and Composite Alignment Rules

4. **AC-4 (Training pillar — `40%`):** Given a requested ISO week, when the Training score is computed, then it counts **Elumia workout sessions only** (`min(100, round(elumia_sessions / weekly_workout_target * 100))`). Samsung Health External Activities (`US-0014`) are never counted in the Training score, weekly session total, or PRs, and instead appear only as read-only informational badges on the matching day's breakdown.
5. **AC-5 (Nutrition pillar — `35%`):** Given a user with daily nutrition targets (`US-0020`) and logged days in the requested week, when the Nutrition score is computed, then each logged day's quality score is `60%` calorie adherence (`100` within `±10%` of daily `kcal` target, linear decay outside, floored at `0`) plus `40%` protein adherence (`100` at `≥90%` of daily protein target, proportional below). The weekly Nutrition score is `80%` mean daily quality across logged days plus `20%` logging consistency (`logged_days / elapsed_days`). If zero days are logged in the week (or no nutrition targets exist), weekly Nutrition is `null` (`N/A`).
6. **AC-6 (Recovery pillar — `25%`):** Given archived Samsung Health data in `app.health_records` (`US-0019`), when the Recovery score is computed for a day/week, then it combines:
   - **Sleep (`50%`):** `100` for `7h–9h` duration, linear decay below `7h` (and bounded handling above `9h` finalized in technical design);
   - **HRV (`30%`):** compared against the user's personal rolling 28-day median HRV baseline preceding that day (re-normalizing across available Recovery sub-signals if HRV history is absent);
   - **Daily Steps (`20%`):** `min(100, round(steps / daily_step_target * 100))`.
   When a day or week has no watch data across all three sub-signals, Recovery is `null` (`N/A`).
7. **AC-7 (Composite score, re-normalization, and delta):** Given the pillar scores for the requested ISO week, when the Weekly Alignment Score (`0–100`) is computed, then:
   - active pillars combine using base weights `40% Training / 35% Nutrition / 25% Recovery`, automatically re-normalized proportionally whenever one or two pillars are `null` (`N/A`);
   - the response explicitly includes the active effective weights and data coverage metadata so the client always renders the exact formula in use;
   - when all three pillars are `null` (`N/A`), the composite score is `null` (not `0`);
   - the response includes the previous ISO week's composite score and delta (`delta_vs_previous_week`, `null` when either week has no score).
8. **AC-8 (Daily Alignment Score & rest-day non-penalty):** Given each day of the requested ISO week, when its daily score is computed, then rest days (days with no Elumia workout) are never penalized for lacking a workout and are scored solely across active daily pillars (`Nutrition` and/or `Recovery`); future days return `null` with an explicit status; and today returns an explicit `in_progress` indicator.

### Experience (`Home` Integration and `Weekly Briefing` Screen)

9. **AC-9 (`Home` hero card & `Account & Preferences` replacement):** Given an onboarded user, when `Home` loads, then:
   - a spacious `Weekly Alignment` `ObservatoryCard` renders at the top of `Home` (below the welcome header and above `Daily Nutrition` and `Weekly Telemetry`), displaying the `0–100` Observatory ring, `Δ vs prev week`, the three pillar progress bars (`TRAIN`, `FUEL`, `RECOV`) with clear `N/A` treatment when absent, and the active formula/target summary;
   - the redundant `Account & Preferences` card is removed from `Home`, replaced by a compact preferences subtitle in the welcome area and a `Profile →` header shortcut (full preferences remain in the `Profile` tab).
10. **AC-10 (`Weekly Briefing` screen & week navigation):** Given the user taps the `Weekly Alignment` card on `Home`, when the `Weekly Briefing` screen opens, then it renders the full Alignment Index ring, `Δ vs prev week`, active formula disclosure, pillar breakdown, and 7-day daily score list (showing workout summary, `★` PR badge, External Activity badge if present, nutrition totals, and watch metrics). Users can navigate backward and forward across past ISO weeks (`← / →`) and cannot navigate past the current week.
11. **AC-11 (Day drill-downs & quick target editor):** Given the `Weekly Briefing` screen, when the user taps a day row, then they can jump directly to that day's workout session(s) (or `Workouts` history) and that calendar day in `Nutrition`. Tapping `Targets` opens an in-flow editor for `weekly_workout_target` and `daily_step_target` (also editable in `Profile`) that saves via the API and refreshes the briefing.
12. **AC-12 (States, accessibility, and freshness):** Given the `Home` hero card and `Weekly Briefing` screen, when data is loading, fails to load, or has zero logged pillars for a week, then dedicated loading, retryable error, and empty states render without blocking other `Home` cards; status differences are conveyed via text/labels (not color alone) and readable by screen readers; and logging/editing a workout, meal, or target refreshes the briefing upon return.

### Integration

13. **AC-13 (Contract and regression):** Given the completed story, when the checks mandated by all impacted areas run, then the OpenAPI export has no drift, `@elumia/api-client` builds cleanly, and Supabase RLS integration tests, FastAPI unit tests, and mobile tests pass (including updated `Home` screen tests reflecting the `Account & Preferences` card replacement). Existing `US-0004` Weekly Workout Summary / PR behavior and `US-0020` Nutrition diary behavior remain unchanged.

## Out of Scope

- User-editable pillar weights (`40/35/25`) or custom sleep-duration targets in V1.
- AI-generated text, automated coaching recommendations, or medical/clinical readiness claims.
- Counting Samsung Health External Activities toward the Training score, weekly workout count, streaks, or PRs.
- Background jobs, scheduled weekly score snapshots, push notifications, emails, or CSV/PDF exports.
- Adding a new tab to the Precision Dock (the 5-tab target remains `Home · Workouts · Nutrition · Habits · Profile`).
- Multi-week trend charts (`US-0008`) or cross-domain scatter/correlation explorers (future idea).

## Dependencies and Constraints

- **Story / ADR dependencies:** `US-0004` (`Done`), `US-0020` (`In Review` / required for Nutrition pillar), `US-0019` (`In Review` / optional Recovery data source; seamlessly compatible with future `US-0018`), `ADR-0001`, `ADR-0002`, `ADR-0003`.
- **Technical and security constraints:**
  - All Alignment Score and pillar calculations must execute deterministically on FastAPI (single source of truth; clients never recompute scores).
  - Adding `weekly_workout_target` and `daily_step_target` columns to `app.profiles` (and any read-performance index on `app.health_records`) requires explicit human schema approval during technical design before any migration is written.
  - No new prod/dev package dependency is approved by this story (Observatory ring SVG uses existing `react-native-svg`).
  - Queries over `app.health_records` (which may hold 100k+ rows per user per `US-0019`) must stay bounded to the selected week plus the 28-day HRV baseline window and stay well within interactive API latency budgets.
  - Must work across iOS, Android, and Web and strictly follow [DESIGN_SYSTEM.md](../../designs/DESIGN_SYSTEM.md) across all 10 Space Themes.

## Resolved Design Points

Approved by the user on 2026-12-24 and recorded in [us-0028-weekly-observatory-briefing.md](../../designs/features/us-0028-weekly-observatory-briefing.md):

- **Scoring curves (`D1`, `D2`):** calories, sleep, and the HRV baseline comparison.
- **Archive reads (`D3`):** three Samsung Health categories: sleep, HRV, and the daily step trend.
- **API (`D4`):** one briefing endpoint; the two targets extend the existing profile endpoints.
- **Daily Training (`D5`):** `100` on days with an Elumia workout, no Training score on rest days.
- **Current day (`D6`):** narrows the term *Elapsed days*: today counts for Nutrition only at 90% of both the calorie and protein targets, and for steps only at the step target.
- **Training `N/A` (`D7`):** adds to `AC-4` the cases in which a week without workouts is `N/A` instead of `0`.
- **Schema (`S1`, `S2`):** the two `app.profiles` columns are approved; no index is added to `app.health_records`.

Where `D6` and `D7` differ from the wording above, the design prevails.

## Derived Tasks

- [x] [`TASK-0118`](../../delivery/tasks/archive/US-0028/TASK-0118-supabase-observatory-targets-columns.md) (`#189`)
- [x] [`TASK-0119`](../../delivery/tasks/archive/US-0028/TASK-0119-api-observatory-daily-scoring.md) (`#190`)
- [x] [`TASK-0120`](../../delivery/tasks/archive/US-0028/TASK-0120-api-observatory-weekly-scoring.md) (`#191`)
- [x] [`TASK-0121`](../../delivery/tasks/archive/US-0028/TASK-0121-api-profile-observatory-targets.md) (`#192`)
- [x] [`TASK-0122`](../../delivery/tasks/archive/US-0028/TASK-0122-api-shared-timezone-helper.md) (`#193`)
- [x] [`TASK-0123`](../../delivery/tasks/archive/US-0028/TASK-0123-api-weekly-briefing-endpoint-training.md) (`#194`)
- [x] [`TASK-0124`](../../delivery/tasks/archive/US-0028/TASK-0124-api-weekly-briefing-nutrition.md) (`#195`)
- [x] [`TASK-0125`](../../delivery/tasks/archive/US-0028/TASK-0125-api-weekly-briefing-recovery-external-activities.md) (`#196`)
- [x] [`TASK-0126`](../../delivery/tasks/archive/US-0028/TASK-0126-api-weekly-briefing-isolation-latency.md) (`#197`)
- [x] [`TASK-0127`](../../delivery/tasks/archive/US-0028/TASK-0127-api-client-weekly-briefing-openapi-codegen.md) (`#198`)
- [x] [`TASK-0128`](../../delivery/tasks/archive/US-0028/TASK-0128-mobile-home-stack-tab-state.md) (`#199`)
- [x] [`TASK-0129`](../../delivery/tasks/archive/US-0028/TASK-0129-mobile-alignment-ring.md) (`#200`)
- [x] [`TASK-0130`](../../delivery/tasks/archive/US-0028/TASK-0130-mobile-weekly-alignment-hero-card.md) (`#201`)
- [x] [`TASK-0131`](../../delivery/tasks/archive/US-0028/TASK-0131-mobile-home-header-preferences.md) (`#202`)
- [x] [`TASK-0132`](../../delivery/tasks/archive/US-0028/TASK-0132-mobile-profile-briefing-targets.md) (`#203`)
- [x] [`TASK-0133`](../../delivery/tasks/archive/US-0028/TASK-0133-mobile-weekly-briefing-screen.md) (`#204`)
- [x] [`TASK-0134`](../../delivery/tasks/archive/US-0028/TASK-0134-mobile-weekly-briefing-day-rows.md) (`#205`)
- [x] [`TASK-0135`](../../delivery/tasks/archive/US-0028/TASK-0135-mobile-briefing-targets-modal.md) (`#206`)
- [x] [`TASK-0136`](../../delivery/tasks/archive/US-0028/TASK-0136-docs-readme-sync-api-us-0028.md) (`#207`)
- [x] [`TASK-0137`](../../delivery/tasks/archive/US-0028/TASK-0137-docs-readme-sync-mobile-latency-us-0028.md) (`#208`)

## Definition of Ready Checklist

- [x] Product scope approved in [PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) (Sections 3.4 and 3.10).
- [x] Testable acceptance criteria and explicit *Out of Scope* defined.
- [x] Technical design approved, with the open points and additive `app.profiles` schema change explicitly approved (2026-12-24).
- [x] Satisfies every criterion in [DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) prior to transitioning to `Ready`.
