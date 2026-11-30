# apps

## Overview

Directory contenitore delle applicazioni eseguibili del monorepo `ProjectElumia`, governate dalle regole centrali in [../AGENTS.md](../AGENTS.md) e registrate nel workspace JavaScript/TypeScript `[../pnpm-workspace.yaml:packages]` per la parte client. Raggruppa il servizio backend Python/FastAPI e l'applicazione client multi-piattaforma Expo/React Native.

## Subdirectories & Boundaries

- `api`: [./api/README.md](./api/README.md) - Workspace del backend Python 3.13 / FastAPI gestito con `uv`, comprendente il modulo HTTP `app/` (`GET /health`) e lo scaffold iniziale `src/api/`.
- `mobile`: [./mobile/README.md](./mobile/README.md) - Workspace del client mobile (iOS, Android) e web basato su Expo SDK 58, React Native 0.88, Expo Router e TypeScript strict, regolato localmente da [./mobile/AGENTS.md](./mobile/AGENTS.md).
