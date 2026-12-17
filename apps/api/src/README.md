# src (`apps/api/src`)

## Overview

Source layout container (`src/`) packaged by `uv_build` for the `ProjectElumia` backend workspace (`apps/api/`). Houses the installable `api` Python package exposing the ProjectElumia FastAPI ASGI service.

## Subdirectories & Boundaries

- `api`: [./api/README.md](./api/README.md) — Core FastAPI ASGI package (`api.main:app`) exposing `GET /health`, `/v1/me`, `/v1/exercises`, `/v1/workouts`, and `/v1/workout-templates` with `config.py`, `auth/`, `db/`, `routers/`, and `schemas/`.
