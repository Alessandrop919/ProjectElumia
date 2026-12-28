# ProjectElumia — Product Brief (`PRODUCT_BRIEF.md`)

- **Document:** `docs/product/PRODUCT_BRIEF.md`
- **Status:** `Approved`
- **Date:** `2026-12-28`
- **Owner:** `Alessandro Petrini`

---

## 1. Product Vision and Phased Platform Strategy

**ProjectElumia** is a cross-platform **Personal Performance & Habits Observatory** targeting **iOS, Android, and Web** from a unified monorepo (`apps/mobile/` built with React Native, Expo, and TypeScript; `apps/api/` built with Python and FastAPI; `packages/api-client/` providing generated TypeScript API contracts; and `supabase/` providing PostgreSQL 17, Supabase Auth, and future Supabase Storage). It unifies **Workouts**, **Nutrition**, **Daily Habits**, and **Personal Goals** inside the First Light visual language defined in [DESIGN_SYSTEM.md](../designs/DESIGN_SYSTEM.md).

To prevent security debt, broken trust boundaries, and schema coupling as domain modules expand, ProjectElumia follows a phased platform-first strategy:

1. **V1 Foundation Slice (Delivered — `US-0001`):** Deliver a complete, production-structured vertical slice covering user authentication, mandatory email verification, cross-platform session persistence, password recovery, atomic first-time onboarding, and account profile preferences, backed by defense-in-depth JWT verification and PostgreSQL Row Level Security (RLS).
2. **V1.1 Post-Login Shell & Generated Avatar (Delivered — `US-0002`):** Establish the authenticated cross-platform navigation shell (`Home` and `Profile` tabs), a personalized authenticated `Home` screen, automatic illustrated avatar generation via DiceBear (with strict backend whitelist validation and local initials fallback), and synced app appearance persistence.
3. **Design System & Space Theme Alignment (Delivered — `US-0003`):** Align `apps/mobile/` to the canonical Observatory visual identity in [DESIGN_SYSTEM.md](../designs/DESIGN_SYSTEM.md) (10 Space Themes — 5 Dark Observatory with `umbra` default and 5 Daylight Ephemeris with `aphelion` default — signature `brandAmber`, 4-point SVG logo, local `IBM Plex Sans` & `JetBrains Mono` fonts, Core UI primitives, and Style A Precision Dock for `Home` + `Profile`) and evolve the profile appearance contract from `accent_color` to `{ theme_mode, dark_theme, light_theme }`.
4. **Workouts Core (Delivered — `US-0004`):** Introduce the first domain module in dedicated `app.*` tables linked to `auth.users(id)`: structured hybrid workout sessions (`strength` + `cardio`), a pre-populated read-only standard exercise catalog (45 exercises with single-frame movement artwork; a shared placeholder until the per-exercise illustrations are delivered) plus RLS-isolated user custom exercises, session CRUD and "Duplicate previous session", a new `Workouts` tab in the Precision Dock (toward the 4-tab target `Home · Workouts · Profile · Habits`), normalized intra-session `Constellation Workout Map` charts and full per-exercise summary tables on History cards and Session Detail, backend-computed `[pr: ★]` badges per exercise, and a Weekly Workout Summary card on `Home` replacing the "Workspace ready" placeholder.
5. **Workout Templates (Delivered — `US-0005`):** Add private, reusable workout templates with per-set targets that start as pre-filled sessions.
6. **Samsung Health Export Import & External Activities (Delivered — `US-0014`):** Import the workout sessions recorded by a Samsung Galaxy Watch from the user's Samsung Health personal-data export into a private health data archive, and show them as read-only External Activities in the `Workouts` history.
7. **Nutrition Core & Saved Meals (Planned — `US-0020`):** Introduce the Nutrition domain pillar in dedicated `app.*` tables (`ON DELETE CASCADE` to `auth.users(id)`), completely independent of the Samsung Health archive: daily calorie (`kcal`) and 3-macro (`Protein`, `Carbohydrates`, `Fat` in `g`) tracking against fixed manual daily targets, 4 standard meal slots (`Breakfast`, `Lunch`, `Dinner`, `Snacks`) with timezone-aware day navigation (`profiles.timezone`), Open Food Facts search and barcode lookup via FastAPI proxy/cache with immutable `100g` nutrition snapshots persisted in PostgreSQL (no pre-populated food catalog), RLS-isolated user custom foods, cross-platform barcode lookup (`expo-camera` scanner on iOS/Android; text search and manual `EAN`/`UPC` entry on Web), private reusable Saved Meals applied as independent editable copies, a new `Nutrition` section in the dock, and a Daily Macro/Calorie Summary card on `Home`.
8. **Full Health Data Archive (Planned — `US-0019`):** Extend the export import to every health data category and per-session sample file, with resumable chunked import.
9. **Health Connect Continuous Sync (Planned — `US-0018`):** Keep the archive current on Android by reading Samsung Health data from Android Health Connect.
10. **Live Workout Session & Rest Timer (Delivered — `US-0007`):** Add set check-off during training, measured workout duration, and a rest timer, on the existing workout API (Section 3.11).
11. **Progress Trends (Delivered — `US-0008`):** Add the trend of one exercise across several sessions, on the existing exercise history API (Section 3.12). Every other multi-session chart stays deferred.
12. **Daily Habits & Streaks (Planned — `US-0006`):** Add timezone-aware daily habit check-ins, streaks, and a streak visualization. The place of `Habits` in the navigation is decided when this story is designed.
13. **Personal Goals (Planned — `US-0009`) & Platform Hardening (Future):** Add Personal Goals (`Orbital Goal Rings`) linked to workouts and habits, alongside platform hardening (In-App Account Deletion `US-0010`, mandatory before the first public release; Custom Avatar Upload via Supabase Storage; OAuth/MFA; and CI/E2E automation).

**First Light Redesign (Delivered — `US-0029`–`US-0036`):** Every screen uses the First Light design system in place of the Observatory look. `US-0029` delivered the foundations, `US-0030` to `US-0035` the screens, and `US-0036` removed what was left of the old look.

**Workout Insights (Planned — `US-0024`, `US-0025`, `US-0026`, `US-0027`; not yet sequenced):** Add read-only insights computed from existing Elumia workout data: per-exercise history with an estimated one-rep max, weekly muscle group balance, a monthly training report, and filters and search in the `Workouts` history (Section 3.9).

**Cross-Domain Observatory (Planned — `US-0028`; not yet sequenced):** Introduce the first cross-domain synthesis layer uniting Elumia workouts, nutrition adherence, and archived Samsung Health recovery signals into a transparent Weekly Alignment Index (`0–100`) and full Weekly Briefing screen (Section 3.10).

**Everyday Use Refinements (Planned — `US-0038`–`US-0045`):** Make the app easier to read at a glance and faster to use: clearer controls, collapsible exercise editing, a shared food library with photos, one page per meal, optional body data with suggested targets, a new session report, `Home` for past days, and a set of symbols and figures (Section 3.13).

Story IDs are stable identifiers and do not indicate delivery order; the sequence above does.

No unapproved domain module, entity, or workflow outside the active approved scope may be implemented without explicit human approval in a revision of this brief.

## 2. Target Users

- **Authenticated Individual End Users (Current Approved Scope):** Individuals using ProjectElumia on native mobile devices (iOS and Android) or desktop/mobile Web browsers who want a focused, high-precision personal performance observatory offering:
  - straightforward email-and-password registration with verified email ownership, resilient sessions, and self-service password recovery;
  - an unambiguous first-time account setup step and editable personal preferences (`display_name`, `locale`, `timezone`, `unit_system`, and synced Space Themes);
  - fast, structured logging of hybrid strength and cardio workouts with automatic `metric`/`imperial` unit conversion, session duplication, weekly progress telemetry, and automatic personal record (`[pr: ★]`) recognition;
  - strict isolation of their personal account, workout, nutrition, and health records from all other users and safe single-device sign-out;
  - structured daily calorie (`kcal`) and macronutrient (`Protein`, `Carbohydrates`, `Fat` in `g`) logging against fixed manual daily targets, optionally suggested from body data, across four meal slots, backed by Open Food Facts search and barcode lookup, immutable nutrition snapshots, custom foods, and reusable Saved Meals (planned: `US-0020`);
  - a private, complete archive of the health and activity data recorded by their Samsung Galaxy Watch through Samsung Health, kept for future analysis inside Elumia (delivered: `US-0014`; planned: `US-0019`, `US-0018`);
  - read-only insights into their own training: progress on each exercise, balance across muscle groups, monthly review, and fast retrieval of past sessions (planned: `US-0024`, `US-0025`, `US-0026`, `US-0027`);
  - a unified cross-domain weekly Observatory view combining workouts, nutrition adherence, and optional watch recovery signals into a transparent `0–100` Weekly Alignment Score with day-by-day drill-downs (planned: `US-0028`).

## 3. Current Approved Product Scope (`V1` / `V1.1` / `US-0003` / `US-0004` / `US-0005` / `US-0014` / `US-0007` / `US-0008`; planned `US-0020` / `US-0019` / `US-0018` / `US-0024`–`US-0028`)

### 3.1 Authentication and Session Lifecycle

- **Email/password registration and mandatory email confirmation:** Users register with an unused email address and a password of at least 8 characters (confirmed client-side). Email verification is mandatory in both local development (via Mailpit) and production; unverified login attempts are rejected, and users can request a resent verification email.
- **Cross-platform verification callback handling:** Opening the confirmation link routes to `/callback` on Web or `elumia://callback` on native mobile. On the same device/browser, PKCE code exchange authenticates the user directly; if opened on another device lacking the local PKCE `code_verifier`, the account is still confirmed server-side and the UI guides the user to sign in manually.
- **Sign-in, persistence, and automatic token refresh:** Valid credentials establish a persistent session stored in `expo-secure-store` on iOS/Android and `window.localStorage` on Web (client-only SPA mode). Expired access tokens refresh automatically while the refresh token remains valid.
- **Resilience to transient outages vs. revoked credentials:** Invalid or revoked sessions (`401`) clear local session state and return the user to sign-in. Temporary network failures or upstream auth verification outages (`503`) during app bootstrap preserve the stored session with a retryable error state; transient failures during profile form submissions preserve user input with an in-place retryable error banner.
- **Same-device password recovery:** Verified users who forget their password can request a recovery link (`/reset-password` on Web or `elumia://reset-password` on mobile), set a new confirmed password of at least 8 characters on the same device/browser, and have the temporary recovery session cleared locally (`scope: 'local'`) before signing in with the new password. Cross-device attempts without the local PKCE `code_verifier` display clear instructions to request a link from the same device.
- **Single-device sign-out:** Signing out terminates only the active device/browser session (`scope: 'local'`), leaving other signed-in devices unaffected.

### 3.2 First-Time Onboarding and Account Profile Management

- **Deterministic onboarding state projection:** Authenticated bootstrap queries `GET /v1/me`, which returns `200 OK` with `{ user_id, profile, onboarding_state }` (`"needs_profile"` when no `app.profiles` row exists, `"completed"` once created) without creating incomplete placeholder rows at signup or emitting expected-path `404` errors.
- **Mandatory onboarding gate:** Any authenticated user in `"needs_profile"` state is routed exclusively to the onboarding profile-setup screen (`/(onboarding)/profile-setup`) until profile setup succeeds, with an explicit "Sign out" option available to switch accounts.
- **Atomic lazy profile creation and editing:** Submitting `PUT /v1/me/profile` atomically creates (during onboarding) or updates (from the main profile screen) the user's `app.profiles` record with:
  - `display_name` (required, trimmed length `1..80`);
  - `locale` (optional on write, pre-filled from device defaults with `"en"` fallback, BCP-47-like tag `2..35` chars);
  - `timezone` (optional on write, pre-filled from device defaults with `"UTC"` fallback, validated IANA timezone identifier `1..64` chars);
  - `unit_system` (optional on write, `"metric"` or `"imperial"`, defaulting to `"metric"`).

### 3.3 Security, Data Isolation, and Contract Integrity

- **Dual-plane trust boundary:** Clients communicate directly with Supabase Auth for credential operations (**Identity Plane**) and exclusively with FastAPI for application reads and writes (**Application Plane**). Application tables live in a dedicated PostgreSQL `app` schema excluded from PostgREST exposure.
- **Independent asymmetric JWT verification and database RLS:** FastAPI validates Supabase `ES256` JWTs via cached JWKS before acquiring a database connection and executes queries inside transactions using a dedicated `NOBYPASSRLS` role (`elumia_api`) with `SET LOCAL ROLE authenticated` and `FORCE ROW LEVEL SECURITY` on `app.profiles`.
- **Single API contract source of truth:** FastAPI's OpenAPI 3.1 schema generates the shared TypeScript client and types in `packages/api-client/` (`@elumia/api-client`).
- **Schema deletion readiness:** `app.profiles.id` references `auth.users(id) ON DELETE CASCADE` and stores no duplicate email column.

### 3.4 Post-Login Application Shell, Generated Avatar, and Space Theme Personalization (`V1.1` / `US-0002` & `US-0003`)

- **First Light (`US-0029`):** [DESIGN_SYSTEM.md](../designs/DESIGN_SYSTEM.md) decides the look of every screen. Names of Observatory components elsewhere in this brief (`ObservatoryCard`, `TelemetryTag`, `Constellation Workout Map`, `Precision Dock`, `[pr: ★]`) identify features already delivered, not their look.
- **Unified cross-platform dock:** Authenticated, onboarded users on iOS, Android, and Web navigate through one dock: at the bottom on phones, vertical on the left on wide screens. It has four sections, `Today` (the `Home` screen), `Workouts`, `Nutrition`, and `Profile`, and a central action to log food or start a workout. In `Food` mode, the quick-log sheet also offers one-tap shortcuts for the user's Saved Meals and for copying the previous day's entries from the same meal slot, using the existing diary and saved-meal APIs. The place of `Habits` is decided in `US-0006`. `Home` is the default post-login and post-onboarding landing screen.
- **Authenticated `Home` screen (`US-0030`):** Shows today on one screen: the date and the avatar, which opens `Profile`; calories and macros against the daily targets; the four meals of today with a direct action to log food in each; the next workout; the week, with the alignment score, one moon phase for each day, and the training totals of `US-0004`; and the trend of the exercise found in the most of the latest sessions (Section 3.12). The three pillars, the formula, and the weekly targets are on the `Weekly Briefing`. Account details and preferences are on `Profile`. The user can also open `Home` for a past day (`US-0044`): meals, workouts, and week are those of that day, and logging food from a meal uses that date. The exercise trend and the next workout show only on today. The Elumia logo returns to today. Future days are not available.
- **Next workout on `Home`:** The app proposes the least recently used template among those already used, or the first one created if none was used. After a session today it shows that session instead. This is a shortcut, not a training plan: nothing is scheduled or stored.
- **Automatic illustrated avatar generation (DiceBear):** First-time onboarding remains fast and unchanged; upon profile creation (`PUT /v1/me/profile`), the backend automatically assigns a DiceBear `9.x` PNG avatar URL stored in `app.profiles.avatar_url` (with deterministic backfill for existing profiles). From `Profile`, users can switch among a curated whitelist of approved DiceBear styles and trigger "Regenerate" (new seed). FastAPI strictly validates/constructs `avatar_url` against the approved DiceBear whitelist (rejecting arbitrary external URLs), and the client renders a deterministic local initials fallback if offline or if image loading fails.
- **Synced Space Theme personalization ([DESIGN_SYSTEM.md](../designs/DESIGN_SYSTEM.md)):** Users configure `theme_mode` (`"system"`, `"light"`, or `"dark"`, defaulting to `"system"`), `dark_theme` from 5 dark themes (`"umbra"` default, `"betelgeuse"`, `"cassiopeia"`, `"europa"`, `"kepler"`), and `light_theme` from 5 light themes (`"aphelion"` default, `"solstice"`, `"lyra"`, `"aurora"`, `"ares"`). Themes change the sky and the light, not the shapes. Preferences persist in `app.profiles` (synced across devices via `GET /v1/me` and `PUT /v1/me/profile`) and are cached locally on the device (`elumia.appearance.v2`) using existing platform storage to avoid visual theme flashes on cold startup.

### 3.5 Workouts Core (`US-0004`)

- **Structured hybrid workout sessions:** Users log sessions that support both `strength` and `cardio` modalities within the same session (or pure strength / pure cardio sessions):
  - **Strength sets:** ordered sets with repetition count (`reps`), canonical load stored in kilograms (`weight_kg`, nullable for bodyweight exercises) converted on the client according to `profiles.unit_system` (`kg` / `lb`), and optional `rpe` (`1.0`–`10.0`).
  - **Cardio entries:** ordered entries with duration in seconds (`duration_seconds`), canonical distance stored in kilometers (`distance_km`, optional) converted on the client according to `profiles.unit_system` (`km` / `mi`), and optional `rpe` (`1.0`–`10.0`).
- **Standard exercise catalog + isolated custom exercises:**
  - A curated baseline catalog of ~40–50 standard strength and cardio exercises is pre-populated in PostgreSQL (`user_id IS NULL`) and readable (read-only) by all authenticated users.
  - Authenticated users can create, rename/update, and delete their own custom exercises (`user_id = auth.uid()`), strictly isolated via PostgreSQL `FORCE ROW LEVEL SECURITY`. Users can never mutate or delete global catalog entries or view another user's custom exercises.
- **Workout session CRUD, set stars, and "Duplicate previous session":** Users can list their workout history (newest first) where each session card renders its title/date, set stars for its sets, grouped by exercise (`US-0033`, [DESIGN_SYSTEM.md](../designs/DESIGN_SYSTEM.md) Section 8.3; personal records are shown as text with `★`), and a complete compact table of every exercise in the session (with single-frame movement artwork keyed by standard `slug` and Observatory SVG fallback for custom exercises, set/rep or duration summary, and top load/time). Users can inspect full session details, create new sessions, edit existing sessions, delete sessions, and launch a pre-filled new session via "Duplicate previous session" (cloning the structure and sets of an existing session into a new session without mutating the source session).
- **Backend-computed `[pr: ★]` badges:** FastAPI computes Personal Record (`PR★`) flags per exercise from the user's persisted workout history (for strength: highest `weight_kg` or highest `reps` for bodyweight exercises; for cardio: longest `distance_km`, or longest `duration_seconds` when distance is absent) and returns them in API responses so the client marks personal records with a star without duplicating PR logic across platforms.
- **Precision Dock `Workouts` tab & `Home` Weekly Summary:**
  - Adds the `Workouts` tab to the `(app)` Precision Dock (`Home · Workouts · Profile`; `Habits` reserved for `US-0006`).
  - Replaces the `Home` "Workspace ready" placeholder card with a **Weekly Workout Summary** `ObservatoryCard` powered by the backend (using the user's `profiles.timezone` for ISO Monday–Sunday week boundaries): weekly sessions count, total strength volume (`kg`/`lb`), total cardio distance (`km`/`mi`), weekly workout streak (consecutive active weeks), a clickable `LAST · <title>` shortcut into the latest session detail, and a primary Group A `+ Log Workout` CTA.
- **Exercise editing (`US-0039`):** In the logger, the live workout, and the template editor, each exercise can be collapsed to a one-line summary and expanded to edit its sets. Changing the order of exercises is animated.
- **Session report (`US-0043`):** The session detail opens with general information: date, duration, muscle groups trained, volume or distance, exercises and sets, average RPE, records, estimated calories burned, and the change in volume from the previous session of the same template. Below, each exercise has its own section with its sets and its trend over the latest 8 sessions up to that date. Records are marked in place, with no separate banner.

### 3.6 Workout Templates (`US-0005`)

- **Private reusable templates:** Users create, edit, duplicate, and delete their own templates, from scratch or from an existing session ("Save as template"). A template holds ordered exercises and per-set targets: fixed or ranged repetitions for strength, and a single duration and/or distance for cardio. It stores no weight, RPE, or notes.
- **Start as a pre-filled session:** Starting a template opens the workout logger without persisting anything until the user saves. Repetition targets appear as hints, cardio targets are pre-filled, and weights are suggested from the user's most recent session containing each exercise.
- **Independent history:** A saved session is an independent copy with an optional reference to its origin template. Editing or deleting a template never changes past sessions.
- **`Workouts` tab placement:** Templates are reached through a `History | Templates` selector as a flat list ordered by most recent use. `+ Log Workout` continues to open an empty logger.

### 3.7 Health Data Integration (`US-0014`; Planned — `US-0019`, `US-0018`)

Samsung Health offers no cloud API to third parties: Galaxy Watch data reaches only the Samsung Health app on the paired Android phone. Elumia therefore collects it through two read-only channels and stores it in a private per-user archive.

- **Single source:** Only data written by Samsung Health is imported. Other apps that write to Android Health Connect are ignored.
- **Health Data Archive:** Every imported record is kept as one archive row per source record, holding the source, the data type, start and end times, the source record identifier, and the complete original payload. Per-record samples, such as heart rate during a workout, stay inside the same row. The archive is isolated per user by PostgreSQL `FORCE ROW LEVEL SECURITY` and is never editable by the user.
- **Excluded categories:** Samsung Health app settings, gamification, and profile data are not archived: badges, preferences, service preferences, social status, reports, food favorites and frequent foods, and the Samsung Health user profile.
- **Times:** Times are stored in UTC together with the original UTC offset of each record. Records are displayed in the local time at which they happened, not in the current profile timezone. Export categories without an offset are stored without one: daily records show their calendar day, and other records show in the profile timezone.
- **External Activities:** Workout sessions in the archive are also exposed as read-only **External Activities**: a normalized Elumia activity type (the original Samsung code is kept), start and end, duration, distance, calories, and average, minimum, and maximum heart rate. They appear in the `Workouts` history among Elumia sessions with a Samsung Health source badge and open a read-only detail. They are not counted in the Weekly Workout Summary, the weekly streak, or personal records.
- **Samsung Health export import (`US-0014`, `US-0019`):** On Web or Android, the user selects the ZIP file produced by Samsung Health's "Download personal data". The app opens the ZIP on the device and sends its files in small chunks, each a batch of whole files or a part of one large file; FastAPI validates and parses each file and never stores the original file. Re-importing a newer export merges without duplicates, using Samsung's record identifier. `US-0014` imports workout sessions only; `US-0019` imports every other category and the per-record sample files, with progress and resumption.
- **Health Connect sync (`US-0018`):** On Android only, the app reads Samsung Health data from Health Connect when it is opened, including a return from the background, and when the user selects `Sync now`, with no background sync. It requests access to all history Health Connect holds. Changes and deletions made in Samsung Health are mirrored in the archive.
- **Overlap between the two channels:** For each data type, Health Connect wins. Export data is kept only before the oldest Health Connect record of the same type. Workout sessions near that boundary are deduplicated by activity type and start time, within two minutes.
- **Consent:** Before the first import or sync, the user gives explicit consent on a screen that states which health data is stored, what Elumia uses it for, and how to delete it. The text has a version, and each accepted version is recorded with its time. When a new version widens what is stored or used, import and sync wait until the user accepts it. The rest of the app does not require this consent.
- **Integrations screen:** `Profile` offers an `Integrations` screen showing the connection state and the last import or sync, `Disconnect` (stops syncing, keeps data), and `Delete imported data` (permanently deletes all archived records and External Activities after confirmation).
- **Visibility across platforms:** Imported data is visible read-only on iOS, Android, and Web. The export import runs on Web and Android; the Health Connect sync runs on Android only.
- **Approved dependencies:** `expo-document-picker` and `fflate` (`US-0014`) and `react-native-health-connect` (`US-0018`), each added only by the story that needs it.

### 3.8 Nutrition Core & Saved Meals (Planned — `US-0020`)

- **Independence from Samsung Health:** The Elumia nutrition diary is 100% independent of the Samsung Health Data Archive (`US-0014`, `US-0019`, `US-0018`) to prevent double-counting and maintain zero blocking dependencies between nutrition and health-archive stories.
- **Essential metrics and manual daily targets:** Tracks **Calories (`kcal`)** and **3 Macronutrients (`Protein`, `Carbohydrates`, `Fat` in `g`)** only, with no micronutrients or secondary nutrient fields. Users configure fixed manual daily targets (`kcal`, `Protein g`, `Carbohydrates g`, `Fat g`).
- **Four standard meal slots and timezone-aware day navigation:** Each calendar day (resolved in the user's `app.profiles.timezone` with day-by-day navigation) is organized into 4 standard meal slots (`Breakfast`, `Lunch`, `Dinner`, `Snacks`), rolling up per-slot and daily consumed vs. target calories and macros.
- **Open Food Facts via FastAPI, immutable `100g` snapshots, and custom foods:**
  - **Shared food library, never pre-populated (`US-0040`):** PostgreSQL contains no pre-seeded food catalog. A food found on Open Food Facts enters a library shared by all users when someone scans it, logs it, or adds it to a Saved Meal. The library stores only values that FastAPI downloaded from Open Food Facts, never values sent by a client. Users cannot edit or delete its foods, and nobody can see who added them. Search and barcode lookup run only through FastAPI and read the library first.
  - **Personal food list (`US-0040`):** `Foods` shows the foods the user scanned or used, together with their custom foods. Removing a food from the list changes neither the shared library nor past diary entries. Custom foods stay private.
  - **Food photos (`US-0040`):** Foods from Open Food Facts show their photo, loaded from the Open Food Facts image server and credited under CC BY-SA. Foods without a photo show a drawing.
  - **Meal pages (`US-0041`):** Each meal slot has its own page with its foods, totals, and actions. The diary shows only a summary of each meal.
  - **Immutable local nutrition snapshot:** When an external food is logged or saved in a meal template, its canonical `per 100g` nutritional values (`kcal`, `Protein g`, `Carbohydrates g`, `Fat g`, and identifying metadata) are persisted as an immutable snapshot in PostgreSQL so historical logs never drift if Open Food Facts changes or becomes unreachable.
  - **RLS-isolated custom foods:** Authenticated users can create, update, and delete private custom foods isolated per user via PostgreSQL `FORCE ROW LEVEL SECURITY` (following the custom-exercise ownership pattern of `US-0004`).
- **Cross-platform barcode lookup:** Native iOS and Android provide camera barcode scanning via `expo-camera`; Web provides text search plus manual `EAN`/`UPC` code entry.
- **Saved Meals (`Meal Templates`):** Users create, edit, and delete private reusable lists of foods with predefined gram amounts (`g`), from scratch or from an already-logged meal slot. Applying a Saved Meal to a day and slot inserts an **independent, editable copy**; editing or deleting a Saved Meal never alters past diary logs (following the independent-copy principle of `US-0005`).
- **`Nutrition` section & `Home` daily summary:**
  - Reached from the `Nutrition` section of the dock, with `Diary`, `Meals`, and `Foods` views rebuilt in First Light (`US-0032`).
  - `Home` shows the calories and macros of the shown day, today by default (`profiles.timezone`), against manual targets with direct navigation into `Nutrition` (`US-0030`).
- **Approved dependencies:** `expo-camera` in `apps/mobile/` (`US-0020`, gated to story execution after technical design approval; `apps/api/` reuses existing `httpx` unless an approved design/ADR specifies otherwise).

### 3.9 Workout Insights (Planned — `US-0024`, `US-0025`, `US-0026`, `US-0027`)

Read-only views computed on request from the user's existing Elumia workout data. They add no user-editable data, use only Elumia sessions (External Activities are never counted, consistent with Section 3.7, except where the history filters select them by source), display values according to `profiles.unit_system`, and are isolated per user by the API and PostgreSQL `FORCE ROW LEVEL SECURITY`.

- **Exercise Insights (`US-0024`):** A page per standard or custom exercise, opened from the session detail, the `Workouts` history cards, and the exercise catalog, with the number of sessions, first and last session, best values, the personal record timeline (using the `US-0004` rule), and the session history newest first. Strength exercises show an estimated one-rep max computed on the backend with the Epley formula (`weight_kg × (1 + reps / 30)`) for sets with a weight and `1..12` repetitions; cardio exercises show the longest distance, longest duration, and best average pace.
- **Weekly Muscle Group Balance (`US-0025`):** A `Home` card showing, for the current ISO week in `profiles.timezone` (the same boundaries as the Weekly Workout Summary), the number of strength sets for each of the seven strength muscle groups already stored on exercises (`chest`, `back`, `legs`, `shoulders`, `arms`, `core`, `full_body`), including groups at zero, compared with the previous week, with a drill-down to the week's sessions for a group.
- **Monthly Training Report (`US-0026`):** A `This Month` card on `Home` and a report screen for any past calendar month in `profiles.timezone`: sessions, active days, strength volume, cardio distance, recorded duration, personal record events, and the most frequent exercise, compared with the previous month. It is computed on request; it is never generated by a scheduled job or sent by notification or email.
- **Workout History Filters & Search (`US-0027`):** Server-side filters on the `Workouts` history by source (`Elumia` or `Samsung Health`), modality, exercise, origin template, and date range, plus a case- and accent-insensitive title search, combined with AND, keeping the newest-first order and pagination. Filters are kept while navigating and reset when the app restarts.
- **No schema or dependency change approved:** These stories add no table, index, database extension, or dependency. Any such need found during technical design requires separate human approval.

### 3.10 Cross-Domain Observatory: Weekly Observatory Briefing (Planned — `US-0028`)

A unified, deterministic cross-domain weekly synthesis computed on request in FastAPI from the user's existing Elumia workouts (`US-0004`), nutrition diary (`US-0020`), and optional archived Samsung Health records (`US-0019`, and seamlessly compatible with future `US-0018`), strictly isolated per user via JWT verification and PostgreSQL `FORCE ROW LEVEL SECURITY`.

- **Transparent Weekly Alignment Score (`0–100`):** Combines three pillars using fixed, disclosed weights — **Training (`40%`)**, **Nutrition (`35%`)**, and **Recovery (`25%`)** — displayed as one main number with the change from the previous ISO week, the score and details of each pillar, and daily scores across ISO Monday–Sunday weeks in `profiles.timezone`. When one or two pillars have no data for the selected week, their score is `N/A` and the composite score automatically re-normalizes across the available pillars while displaying the active formula clearly; when all three pillars are `N/A`, an explicit empty state is shown instead of `0/100`.
- **Training pillar (`40%`):** Scored against a user-configurable `weekly_workout_target` stored on `app.profiles` (default `4`, integer `1..14`): `min(100, round(elumia_sessions / target * 100))`. Counts **Elumia workout sessions only** (consistent with Section 3.7; External Activities are never counted in the score and appear only as informational badges in the daily breakdown). Rest days are never penalized in daily Alignment Scores.
- **Nutrition pillar (`35%`):** Daily quality combines `60%` calorie adherence (`100` within `±10%` of the daily calorie target, linear decay outside) and `40%` protein adherence (`100` at `≥90%` of the daily protein target, proportional below). Weekly Nutrition combines `80%` mean quality across logged days and `20%` logging consistency (`logged_days / elapsed_days`), excluding future days and never penalizing an incomplete current day; returns `N/A` when zero days are logged.
- **Recovery pillar (`25%`):** Read from `app.health_records` (gracefully `N/A` when watch data is absent): `50%` sleep duration (`7h–9h` = `100`, linear decay below `7h`), `30%` HRV compared against the user's personal rolling 28-day median baseline (re-normalized if insufficient HRV history exists), and `20%` daily steps compared against a user-configurable `daily_step_target` stored on `app.profiles` (default `8,000`, integer `1,000..50,000`).
- **`Home` placement & full `Weekly Briefing` screen:** Shows the weekly alignment on `Home` (Section 3.4) and opens the dedicated `Weekly Briefing` screen from there, with previous/next ISO week navigation (`← / →`), quick target editing (`weekly_workout_target`, `daily_step_target`), and day-level drill-downs into existing `Workouts` and `Nutrition` views.
- **Schema & dependency gate:** Adding the two profile target columns (`weekly_workout_target`, `daily_step_target`) and any read-performance index on `app.health_records` requires explicit schema approval during technical design. No new package dependency is approved by this story.

### 3.11 Live Workout Session & Rest Timer (Delivered — `US-0007`)

- **Set check-off:** While training, the user marks each set as completed and can undo it. The session shows how many sets are done and which one is next.
- **Measured duration:** The session starts when the user starts the workout. The elapsed time is measured from the start time, so it stays correct when the app goes to the background, and is saved in the existing `duration_seconds` field. The start time is saved as `performed_at`.
- **Rest timer:** Completing a set starts a countdown that the user can extend or skip. Rest is a training aid: it is not saved.
- **Active workout across screens:** A workout in progress stays reachable from every main screen until it is saved or discarded. Only one workout can be in progress at a time. It is stored only on the device and restored when the app reopens.
- **No contract change:** The session is saved through the existing `POST /v1/workouts`. No endpoint, table, column, or dependency is added.

### 3.12 Exercise Trend (Delivered — `US-0008`, limited scope)

- **One exercise across sessions:** A chart shows the best set of one exercise in its latest 8 sessions, oldest to newest. It draws one measure, the one most of those sessions have (weight or repetitions, distance or duration), says how many sessions are left out, and marks the drawn sessions that set a personal record by the `US-0004` rule.
- **Placement:** The trend is on the Exercise Insights page (`US-0024`) and on `Home`, for the exercise found in the most of the latest 20 sessions. It is also in the session report, up to the date of that session (`US-0043`).
- **Existing data only:** Values come from the existing exercise history endpoint (`US-0024`), use only Elumia sessions, and are displayed according to `profiles.unit_system`. No endpoint, table, column, or dependency is added.

### 3.13 Everyday Use Refinements (Planned — `US-0038`–`US-0045`)

- **Clear controls (`US-0038`):** Every button is recognizable as a button, and the light of the dock stays inside its shape.
- **Optional body data (`US-0042`):** From `Profile`, users can enter weight, height, birth year, sex (or prefer not to say), activity level, and goal (lose, maintain, or gain weight). Every value is optional, visible only to its owner, stored separately from the profile, and can be deleted at any time. It is not requested during onboarding.
- **Suggested daily targets (`US-0042`):** From body data, the app proposes daily calories and macros and explains how it computed them. Targets change only when the user applies the proposal. There is no proposal for users under 18, and the screen says that it is not medical advice.
- **Estimated calories burned (`US-0043`):** Computed from standard activity intensity (MET), current body weight, and session duration, and always labeled as an estimate. It is not shown without a weight or a duration, and it never changes nutrition targets.
- **Symbols and figures (`US-0045`):** Icons and line figures replace redundant text in every section. Each keeps a text equivalent for screen readers.

## 4. Explicit Exclusions (Out of Scope)

- **Extended template features:** Templates supplied by Elumia, folders, multi-week programs, assigning templates to days, template sharing, and automatic progression suggestions are excluded from `US-0005`.
- **Live workout limits (`US-0007`):** Saving rest times or per-set timestamps, notifications, sounds or vibration when rest ends, more than one workout in progress, and prompting to update the origin template when a workout ends.
- **Trend limits (`US-0008`):** Trends of total volume, weekly load, or distance across exercises, comparisons between exercises or templates, forecasts, and any other multi-session or interval visualization. The only exception is the change in volume from the previous session of the same template, in the session report (`US-0043`).
- **Daily Habits (`US-0006`):** Daily habit tracking, habit check-ins, streaks, and their place in the navigation are deferred to `US-0006`.
- **Personal Goals (`US-0009`):** Goal entities, targets, and `Orbital Goal Rings` are deferred to `US-0009`.
- **Manual avatar uploads and file storage:** User-uploaded image files, image pickers, MIME/size validation, and Supabase Storage buckets/policies (deferred; `V1.1` provides automatic DiceBear avatar URLs only).
- **Extended authentication features:** OAuth/social login (Apple, Google, etc.), multi-factor authentication (MFA), in-app email address changes, cross-device/OTP password recovery templates, and multi-device session management (`scope: 'global'`).
- **In-app account deletion execution (`US-0010`):** Deferred, but mandatory before the first public store/web release (`ON DELETE CASCADE` database readiness applies across `app.profiles` and all user-owned `app.*` tables, including workout, nutrition, and health data tables).
- **Offline synchronization and excluded infrastructure:** Offline write queues/sync, Redis, dedicated asynchronous workers, and microservices (excluded per [AGENTS.md](../../AGENTS.md)).
- **Nutrition V1 limits (`US-0020`):**
  - Micronutrients, fiber, sugar/sodium breakdowns, glycemic metrics, photos taken or uploaded by users or AI photo estimation, writing products back to Open Food Facts, pre-populated generic food catalogs, multi-serving recipe yield math or sharing between users, and dynamic TDEE or macro adjustments derived from workouts or External Activities.
  - Reading from or syncing with Samsung Health food records.
  - Hydration & caffeine tracking and daily supplement protocols (future ideas `US-0021`, `US-0022`).
- **Body data limits (`US-0042`):** Weight history and body trends (future idea `US-0011`), body fat and other measurements, health conditions, and targets that change automatically with workouts or weight.
- **Health data integration limits (`US-0014`, `US-0019`, `US-0018`):**
  - Other data channels: the Samsung Health Data SDK, a Wear OS app on the watch, and third-party aggregators such as Terra.
  - Background sync, writing data to Health Connect or Samsung Health, and sources other than Samsung Health.
  - Storing the original export file (no Supabase Storage is introduced).
  - Editing archived records or External Activities, and converting them into Elumia workout sessions.
  - Counting External Activities in the Weekly Workout Summary, streaks, or personal records.
  - Views of daily data, heart rate charts, and automatic matching with Elumia workouts (future ideas `US-0015`, `US-0016`, `US-0017`).
- **Workout insights limits (`US-0024`–`US-0027`):** Multi-session charts (`US-0008`); secondary muscles per exercise and body silhouette artwork; recommended set volumes or training warnings; automatic progression suggestions; scheduled, notified, emailed, shared, or exported reports; yearly or custom-range reports; searching notes, exercise names, or archived health payloads; saved filter presets; and health archive or nutrition data in any insight.
- **Cross-Domain Observatory V1 limits (`US-0028`):** User-editable pillar weights or custom sleep-duration targets; AI-generated prose, coaching, or medical advice; counting Samsung Health External Activities toward the Training score; scheduled/background score pre-computation, push notifications, emails, or report exports; a new Precision Dock tab; and multi-month correlation scatter plots (future idea).
- **Pre-CI E2E harnesses:** Playwright Web E2E, `pgTAP` SQL test runners, and native Detox/Maestro suites are deferred until CI workflows are introduced.

## 5. Planned Future Roadmap (Subject to Human Approval)

Listed in delivery order:

1. **`US-0020` — Nutrition Core & Saved Meals:** `Nutrition` Precision Dock tab, `Home` Daily Macro/Calorie Summary card, manual daily calorie/macro targets, 4 standard meal slots, Open Food Facts proxy/cache via FastAPI with immutable `100g` PostgreSQL snapshots, RLS-isolated custom foods, cross-platform barcode lookup (`expo-camera` on iOS/Android; manual `EAN`/`UPC` + text search on Web), and reusable Saved Meals applied as independent copies (Section 3.8). Independent of Samsung Health.
2. **`US-0019` — Full Health Data Archive:** Import of every other export category and of per-record sample files, with chunked, resumable import and progress. Depends on `US-0014`.
3. **`US-0018` — Health Connect Continuous Sync:** Android read-only sync of Samsung Health data from Health Connect on app open and on demand, mirroring changes and deletions. Depends on `US-0014`.
4. **`US-0007` — Live Workout Session & Rest Timer:** Set check-off during training, measured workout duration, and a rest timer (Section 3.11). Depends on `US-0004`.
5. **`US-0008` — Progress Trends:** Trend of one exercise across its most recent sessions (Section 3.12). Depends on `US-0004` and `US-0024`.
6. **`US-0006` — Daily Habits & Streaks:** Timezone-aware daily habit check-ins, streaks, and a streak visualization.
7. **`US-0009` — Personal Goals (`Orbital Goal Rings`):** Structured personal performance goals linked to workouts and habits with concentric orbital progress rings. Depends on `US-0004` and `US-0006`.

Workout insights, not yet sequenced against the stories above (Section 3.9), each depending on `US-0004`:

- **`US-0024` — Exercise Insights:** Per-exercise history, personal record timeline, and estimated one-rep max.
- **`US-0025` — Weekly Muscle Group Balance:** Weekly strength sets per muscle group on `Home`.
- **`US-0026` — Monthly Training Report:** On-request monthly report with previous-month comparison.
- **`US-0027` — Workout History Filters & Search:** Server-side history filters and title search. Also depends on `US-0005` and `US-0014`.

Cross-Domain Observatory, not yet sequenced against the stories above (Section 3.10):

- **`US-0028` — Weekly Observatory Briefing (Alignment Index):** Transparent `0–100` weekly and daily Alignment Score uniting Elumia workouts (`US-0004`), nutrition adherence (`US-0020`), and optional Samsung Health recovery signals (`US-0019`), with a hero card at the top of `Home` replacing the `Account & Preferences` card and a full `Weekly Briefing` screen with week navigation and day drill-downs. Depends on `US-0004` and `US-0020` (and optionally consumes `US-0019` / future `US-0018` data).

Everyday use refinements, in delivery order (Section 3.13): `US-0038`, `US-0039`, `US-0040`, `US-0041`, `US-0042`, `US-0043`, `US-0044`, `US-0045`. `US-0041` depends on `US-0040`, and `US-0043` depends on `US-0042`.

Platform hardening, not sequenced against the stories above:

- **`US-0010` — In-App Account Deletion:** Introduce an isolated server-side deletion endpoint revoking active sessions and deleting `auth.users` with cascading cleanup. Mandatory before the first public release.
- **Custom Avatar Upload & Supabase Storage:** Introduce an `avatars` Supabase Storage bucket enforced by Storage RLS policies for user-uploaded images alongside the existing DiceBear `avatar_url` presets.
- **OAuth, MFA, Cross-Device Recovery & Session Controls:** Expand identity options and global session revocation.
- **CI Verification & E2E Automation:** Add Playwright + Mailpit Web E2E, `pgTAP`, and automated OpenAPI client drift gates in CI.

### Unapproved Future Ideas

Recorded for later evaluation only. They are not approved scope and require a revision of this brief:

- **`US-0011` — Body Weight & Measurements:** Compare body trends with workout trends.
- **`US-0012` — Data Export:** Download personal history as CSV or JSON.
- **`US-0013` — Template Programs & Calendar:** Multi-week programs and assignment of templates to days.
- **`US-0015` — Daily Health Data Views:** Show archived daily data, such as steps, sleep, and resting heart rate, possibly feeding `US-0006` Habits.
- **`US-0016` — Workout Heart Rate Charts:** Chart the heart rate samples recorded during External Activities.
- **`US-0017` — Automatic Workout Matching:** Link an External Activity to the Elumia workout whose time overlaps it, so the workout shows the watch data. More precise once `US-0007` measures workout start and end.
- **`US-0021` — Nutrition V2: Hydration & Caffeine Tracking:** Fast 1-tap logging of water (`ml` / `fl oz` via `profiles.unit_system`) and caffeine (`mg`), with potential future integration into Samsung Health sleep views (`US-0015`).
- **`US-0022` — Nutrition V3: Supplement Protocol:** Daily supplement stack definition (e.g., creatine, vitamin D, omega-3) with rapid check-ins and natural linkage toward `US-0006` Daily Habits and the Longevity Vault.
- **`US-0023` — Biomarker & Longevity Vault:** Private RLS-isolated longitudinal archive of bloodwork panels, clinical biomarkers with units and optimal reference ranges, medical visits, and supplementation protocols over time, visualized through Observatory `Signal Waveform` charts to observe multi-year trends and correlate them with training, nutrition, and habits.

## 6. Success Criteria (Current Approved Scope)

- All six Critical User Journeys (CUJs 1–6) defined in [v1-auth-onboarding-profile.md](../designs/features/v1-auth-onboarding-profile.md) pass verification across `pytest` (unit and PostgreSQL RLS integration suites), `jest-expo` + React Native Testing Library, and targeted manual checks on Web (with Mailpit) and an Android Development Build.
- The post-login `(app)` Precision Dock shell, DiceBear `9.x` allowlist/fallback pipeline ([v1-1-app-shell-avatar-theme.md](../designs/features/v1-1-app-shell-avatar-theme.md)), and 10 Space Themes (`dark_theme`, `light_theme`, `elumia.appearance.v2`, [DESIGN_SYSTEM.md](../designs/DESIGN_SYSTEM.md), [US-0003](../requirements/user-stories/US-0003-design-system-alignment-space-themes.md)) pass backend, OpenAPI client, and mobile test suites.
- `US-0004` Workouts Core ([US-0004](../requirements/user-stories/US-0004-workouts-core.md), [us-0004-workouts-core.md](../designs/features/us-0004-workouts-core.md)) passes PostgreSQL RLS/constraint integration tests, FastAPI unit tests, `@elumia/api-client` OpenAPI codegen/build checks, and `jest-expo` + RNTL tests covering hybrid workout CRUD, "Duplicate previous session", read-only global catalog + isolated custom exercises, canonical `kg`/`km` storage with `unit_system` conversion, backend-computed `[pr: ★]` badges, `Workouts` tab navigation, and the `Home` Weekly Summary card.
- `US-0005` Workout Templates ([US-0005](../requirements/user-stories/US-0005-workout-templates.md)) satisfies its acceptance criteria across PostgreSQL RLS integration, FastAPI, `@elumia/api-client`, and mobile checks.
- Planned `US-0020` Nutrition Core & Saved Meals ([US-0020](../requirements/user-stories/US-0020-nutrition-core.md)) satisfies its acceptance criteria across PostgreSQL RLS integration, FastAPI (including Open Food Facts proxy/cache contract tests), `@elumia/api-client`, and mobile checks.
- The health data stories `US-0014`, `US-0019`, and `US-0018` each satisfy their acceptance criteria across PostgreSQL RLS integration, FastAPI, `@elumia/api-client`, and mobile checks.
- `US-0007` and `US-0008` each satisfy their acceptance criteria in the mobile checks, with no change to the OpenAPI contract or the database schema.
- `US-0029` First Light foundations ([US-0029](../requirements/user-stories/US-0029-first-light-foundations.md)) satisfies its acceptance criteria in the mobile checks, including contrast on all ten themes, with no change to features, routes, or API contracts.
- The planned workout insights stories `US-0024`, `US-0025`, `US-0026`, and `US-0027` each satisfy their acceptance criteria across PostgreSQL RLS integration, FastAPI, `@elumia/api-client`, and mobile checks, without changing existing Weekly Workout Summary, personal record, or history behavior.
- Planned `US-0028` Weekly Observatory Briefing ([US-0028](../requirements/user-stories/US-0028-weekly-observatory-briefing.md)) satisfies its acceptance criteria across PostgreSQL RLS integration, FastAPI, `@elumia/api-client`, and mobile checks, preserving `US-0004` Weekly Workout Summary / PR behavior and `US-0020` Nutrition diary behavior while gracefully handling missing watch or nutrition data.
- `US-0038` to `US-0045` each satisfy their acceptance criteria in the checks of every area they change, with no cross-user exposure of custom foods, personal food lists, or body data.
- Zero cross-user profile, workout, template, custom-exercise, nutrition, or health data read/write exposure verified at both the FastAPI JWT boundary (`401`) and the PostgreSQL `FORCE ROW LEVEL SECURITY` layer (`elumia_api`).
- Zero manual DTO duplication between FastAPI Pydantic schemas and `apps/mobile/`.

## 7. Governance Traceability

- **User Stories:**
  - [US-0001: User Authentication, First-Time Onboarding, and Account Profile](../requirements/user-stories/US-0001-auth-onboarding-profile.md) (`Done`)
  - [US-0002: Post-Login App Shell, Automatic DiceBear Avatar, and Theme Personalization](../requirements/user-stories/US-0002-app-shell-avatar-theme.md) (`Done`, appearance partially superseded by `US-0003`)
  - [US-0003: Elumia Design System Alignment & Space Theme Contract Evolution](../requirements/user-stories/US-0003-design-system-alignment-space-themes.md) (`Done`)
  - [US-0004: Workouts Core — Hybrid Sessions, Exercise Catalog, PR Badges & Weekly Home Summary](../requirements/user-stories/US-0004-workouts-core.md) (`Done`)
  - [US-0005: Workout Templates](../requirements/user-stories/US-0005-workout-templates.md) (`Done`)
  - [US-0007: Live Workout Session & Rest Timer](../requirements/user-stories/US-0007-live-workout-session.md) (`Done`)
  - [US-0008: Exercise Trend](../requirements/user-stories/US-0008-exercise-trend.md) (`Done`)
  - [US-0014: Samsung Health Export Import & External Activities](../requirements/user-stories/US-0014-samsung-health-export-import.md) (`Done`)
  - [US-0020: Nutrition Core & Saved Meals](../requirements/user-stories/US-0020-nutrition-core.md) (`Done`)
  - [US-0019: Full Health Data Archive from the Samsung Health Export](../requirements/user-stories/US-0019-full-health-data-archive.md) (`In Review`)
  - [US-0018: Health Connect Continuous Sync](../requirements/user-stories/US-0018-health-connect-sync.md) (`Draft`)
  - [US-0024: Exercise Insights](../requirements/user-stories/US-0024-exercise-insights.md) (`Done`)
  - [US-0025: Weekly Muscle Group Balance](../requirements/user-stories/US-0025-weekly-muscle-group-balance.md) (`Draft`)
  - [US-0026: Monthly Training Report](../requirements/user-stories/US-0026-monthly-training-report.md) (`Draft`)
  - [US-0027: Workout History Filters & Search](../requirements/user-stories/US-0027-workout-history-filters-search.md) (`Draft`)
  - [US-0028: Weekly Observatory Briefing — Alignment Index](../requirements/user-stories/US-0028-weekly-observatory-briefing.md) (`Done`)
  - [US-0029: First Light Design System Foundations](../requirements/user-stories/US-0029-first-light-foundations.md) (`Done`)
  - [US-0030: First Light Home](../requirements/user-stories/US-0030-first-light-home.md) (`Done`)
  - [US-0031: First Light Weekly Briefing](../requirements/user-stories/US-0031-first-light-weekly-briefing.md) (`Done`)
  - [US-0032: First Light Nutrition](../requirements/user-stories/US-0032-first-light-nutrition.md) (`Done`)
  - [US-0033: First Light Workouts](../requirements/user-stories/US-0033-first-light-workouts.md) (`Done`)
  - [US-0034: First Light Profile and Integrations](../requirements/user-stories/US-0034-first-light-profile-integrations.md) (`Done`)
  - [US-0035: First Light Access and Onboarding](../requirements/user-stories/US-0035-first-light-access-onboarding.md) (`Done`)
  - [US-0036: First Light Cleanup and Release to `main`](../requirements/user-stories/US-0036-first-light-cleanup.md) (`Done`)
  - [US-0037: Versioned Health Data Consent](../requirements/user-stories/US-0037-health-consent-versioning.md) (`Done`)
  - [US-0038: Clear Dock and Buttons](../requirements/user-stories/US-0038-clear-dock-buttons.md) (`Ready`)
  - [US-0039: Collapsible Exercise Editing](../requirements/user-stories/US-0039-collapsible-exercise-editing.md) (`Ready`)
  - [US-0040: Shared Food Library and Photos](../requirements/user-stories/US-0040-shared-food-library-photos.md) (`Draft`)
  - [US-0041: Meal Pages](../requirements/user-stories/US-0041-meal-pages.md) (`Ready`)
  - [US-0042: Body Data and Suggested Targets](../requirements/user-stories/US-0042-body-data-suggested-targets.md) (`Draft`)
  - [US-0043: Session Report](../requirements/user-stories/US-0043-session-report.md) (`Draft`)
  - [US-0044: Home for a Past Day](../requirements/user-stories/US-0044-home-past-day.md) (`Ready`)
  - [US-0045: Symbols, Figures, and New Dock](../requirements/user-stories/US-0045-symbols-figures-dock.md) (`Draft`)
- **Design Documents:**
  - [Design System: First Light](../designs/DESIGN_SYSTEM.md) (`Approved`)
  - [ProjectElumia V1 Vertical Slice: Authentication, Onboarding, and Account Profile](../designs/features/v1-auth-onboarding-profile.md) (`Implemented`)
  - [ProjectElumia V1.1 Vertical Slice: Post-Login App Shell, Automatic DiceBear Avatar, and Theme Personalization](../designs/features/v1-1-app-shell-avatar-theme.md) (`Implemented`, partially superseded by `US-0003`)
  - [ProjectElumia US-0004 Technical Design: Workouts Core](../designs/features/us-0004-workouts-core.md) (`Approved`)
- **Architectural Decision Records:**
  - [ADR-0001: Dual-Plane Auth Boundary, Async ES256 JWKS Verification, and Transaction-Scoped PostgreSQL RLS via psycopg](../architecture/adr/ADR-0001-auth-jwks-psycopg-rls.md)
  - [ADR-0002: Cross-Platform Session Persistence, Expo Web SPA Mode, PKCE Auth Flows, and Generated OpenAPI Client Contract](../architecture/adr/ADR-0002-session-persistence-web-client-contract.md)
  - [ADR-0005: Shared Read-Only Food Library, Owner-Isolated Personal Food List, Post-Commit Refresh, and Direct Open Food Facts Thumbnails](../architecture/adr/ADR-0005-shared-food-library-photos.md) (`Proposed`)
