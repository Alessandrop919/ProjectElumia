# apps

## Overview

Container directory for executable applications in the `ProjectElumia` monorepo, governed by root [../AGENTS.md](../AGENTS.md) and registered in `[../pnpm-workspace.yaml:packages]` for JavaScript/TypeScript workspaces. Groups the Python/FastAPI backend service (`api`) and the cross-platform Expo/React Native client application (`mobile`) implementing the V1 Auth, Onboarding, and Account Profile slice and the V1.1 unified `(app)` `Tabs` shell (`Home` + `Profile`), DiceBear `9.x` avatar personalization, and synced theme/accent personalization.

## Subdirectories & Boundaries

- `api`: [./api/README.md](./api/README.md) — Python 3.13 / FastAPI backend workspace managed with `uv` (`uv_build`), containing the ASGI package `src/api/` (`GET /health`, `GET /v1/me`, `PUT /v1/me/profile` with DiceBear `9.x` PNG allowlist validation/reconstruction & appearance preferences, async `ES256` JWKS verification, `psycopg_pool` transaction-scoped RLS), `scripts/export_openapi.py`, and its `pytest` unit + RLS integration suite `tests/`.
- `mobile`: [./mobile/README.md](./mobile/README.md) — Cross-platform mobile (iOS, Android) and web SPA client workspace built on Expo SDK 58, React Native 0.88, Expo Router (`(app)` `Tabs` with `Home` + `Profile`), `@supabase/supabase-js`, `@elumia/api-client`, `expo-image` (`UserAvatar`), `ThemeProvider` synchronous `elumia.appearance.v1` cache, ESLint flat config, strict TypeScript, and `jest-expo` + RNTL tests, specialized locally by [./mobile/AGENTS.md](./mobile/AGENTS.md).
