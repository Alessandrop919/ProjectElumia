# apps

## Overview

Container directory for executable applications in the `ProjectElumia` monorepo, governed by root [../AGENTS.md](../AGENTS.md) and registered in `[../pnpm-workspace.yaml:packages]` for JavaScript/TypeScript workspaces. Groups the Python/FastAPI backend service (`api`) and the cross-platform Expo/React Native client application (`mobile`) implementing the V1 Auth, Onboarding, and Account Profile slice, the V1.1 unified `(app)` `Tabs` shell and DiceBear `9.x` avatar personalization, and the Elumia Observatory Design System with 10 synced Space Themes (`dark_theme`, `light_theme`), and `US-0004` Workouts Core.

## Subdirectories & Boundaries

- `api`: [./api/README.md](./api/README.md) — Python 3.13 / FastAPI backend workspace managed with `uv` (`uv_build`), containing the ASGI package `src/api/` (`GET /health`, `GET /v1/me`, `PUT /v1/me/profile` with DiceBear `9.x` PNG allowlist validation/reconstruction & appearance preferences, `/v1/exercises` and `/v1/workouts`, async `ES256` JWKS verification, `psycopg_pool` transaction-scoped RLS), `scripts/export_openapi.py`, and its `pytest` unit + RLS integration suite `tests/`.
- `mobile`: [./mobile/README.md](./mobile/README.md) — Cross-platform mobile (iOS, Android) and web SPA client workspace built on Expo SDK 58, React Native 0.88, Expo Router (`(app)` `Tabs` Style A `PrecisionDock` with `Home` · `Workouts` · `Profile`), `@supabase/supabase-js`, `@elumia/api-client`, `expo-font` (local `IBM Plex Sans` + `JetBrains Mono` `.ttf` assets), `react-native-svg` (`ElumiaLogo` & dot-matrix canvas), `expo-image` (`UserAvatar`), `ThemeProvider` synchronous `elumia.appearance.v2` cache (5 Dark + 5 Light Space Themes), ESLint flat config, strict TypeScript, and `jest-expo` + RNTL tests, specialized locally by [./mobile/AGENTS.md](./mobile/AGENTS.md).
