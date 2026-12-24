# apps

## Overview

Container directory for executable applications in the `ProjectElumia` monorepo, governed by root [../AGENTS.md](../AGENTS.md) and registered in `[../pnpm-workspace.yaml:packages]` for JavaScript/TypeScript workspaces. Groups the Python/FastAPI backend service (`api`) and the cross-platform Expo/React Native client application (`mobile`). See [../docs/product/PRODUCT_BRIEF.md](../docs/product/PRODUCT_BRIEF.md) and [../docs/INDEX.md](../docs/INDEX.md) for active vertical slices and feature designs.

## Subdirectories & Boundaries

- `api`: [./api/README.md](./api/README.md) — Python 3.13 / FastAPI backend workspace managed with `uv` (`uv_build`), containing the ASGI package `src/api/` (Auth/Profile, DiceBear `9.x` allowlist validation & Space Themes, Workouts & Templates, Health Data Archive & Samsung Health import/activity history, read-only weekly observatory briefing, async `ES256` JWKS verification, `psycopg_pool` transaction-scoped RLS), `scripts/export_openapi.py`, and its `pytest` unit + RLS integration suite `tests/`, specialized locally by [./api/AGENTS.md](./api/AGENTS.md).
- `mobile`: [./mobile/README.md](./mobile/README.md) — Cross-platform mobile (iOS, Android) and web SPA client workspace (including the Weekly Observatory Briefing) built on Expo, React Native, Expo Router (`(app)` `Tabs` Style A `PrecisionDock` with `Home` · `Workouts` · `Nutrition` · `Profile`), and TypeScript (exact versions in [./mobile/package.json](./mobile/package.json)), consuming `@supabase/supabase-js`, `@elumia/api-client`, `expo-font` (local `IBM Plex Sans` + `JetBrains Mono` `.ttf` assets), `react-native-svg`, `expo-image`, `ThemeProvider` (`elumia.appearance.v2` cache with 10 Space Themes), ESLint flat config, strict TypeScript, and `jest-expo` + RNTL tests, specialized locally by [./mobile/AGENTS.md](./mobile/AGENTS.md).
