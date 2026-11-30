# apps

## Overview

Container directory for executable applications in the `ProjectElumia` monorepo, governed by root [../AGENTS.md](../AGENTS.md) and registered in `[../pnpm-workspace.yaml:packages]` for JavaScript/TypeScript workspaces. Groups the Python/FastAPI backend service and the cross-platform Expo/React Native client application.

## Subdirectories & Boundaries

- `api`: [./api/README.md](./api/README.md) — Python 3.13 / FastAPI backend workspace managed with `uv` (`uv_build`), containing the ASGI package `src/api/` (`GET /health`) and its `pytest` verification suite `tests/`.
- `mobile`: [./mobile/README.md](./mobile/README.md) — Cross-platform mobile (iOS, Android) and web client workspace built on Expo SDK 58, React Native 0.88, Expo Router, ESLint flat config, and strict TypeScript, specialized locally by [./mobile/AGENTS.md](./mobile/AGENTS.md).
