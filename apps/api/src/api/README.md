# api (`apps/api/src/api`)

## Overview

Core Python package of the `ProjectElumia` backend (`apps/api/src/api/`), built via `uv_build` and registered as the FastAPI CLI entrypoint (`[../../pyproject.toml:tool.fastapi.entrypoint="api.main:app"]`). Exposes the ASGI application instance and baseline health-check route.

## Interface

- `[__init__.py]` — Package marker module for `api`.
- `[main.py:app]` — `FastAPI(title="ProjectElumia API")` ASGI application instance.
- `[main.py:health_check]` — Synchronous route handler bound to `GET /health` (`@app.get("/health")`) returning `{"status": "ok"}` (`dict[str, str]`).

## Invariants

- `None`

## Side Effects

- `None`

## Verification

- Run: `uv run ruff check` (from `apps/api/`)
- Run: `uv run pytest` (from `apps/api/`)
