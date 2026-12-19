# src (`apps/api/src`)

## Overview

`uv_build` `src/` container for `apps/api/`, housing the installable `api` FastAPI package.

## Interface

- `api`: [./api/README.md](./api/README.md) — ASGI package (`api.main:app`) containing `config.py`, `auth/`, `db/`, `routers/`, `health/`, and `schemas/`.

## Invariants

- `uv_build` package boundary; runtime contracts live in [./api/README.md](./api/README.md).

## Side Effects

- None at container level; see [./api/README.md](./api/README.md).

## Verification

Run from `apps/api/`: `uv run ruff check`, `uv run pytest -rs`.
