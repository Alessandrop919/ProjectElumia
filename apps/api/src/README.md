# src (`apps/api/src`)

## Overview

Source layout container (`src/`) packaged by `uv_build` for the `ProjectElumia` backend workspace (`apps/api/`). Houses the installable `api` Python package exposing the ProjectElumia FastAPI ASGI service.

## Subdirectories & Boundaries

- `api`: [./api/README.md](./api/README.md) — Core FastAPI ASGI package (`api.main:app`) exposing `GET /health`, `GET /v1/me`, and `PUT /v1/me/profile` with `config.py`, `auth/`, `db/`, `routers/`, and `schemas/`.
