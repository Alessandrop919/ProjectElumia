# tests (`apps/api/tests`)

## Overview

Automated `pytest` verification suite for the `ProjectElumia` FastAPI backend (`apps/api/`), configured via `[../pyproject.toml:tool.pytest.ini_options]`.

## Interface

- `[test_health.py:test_health_check_returns_ok]` — Integration test using `fastapi.testclient.TestClient(app)` asserting that `GET /health` responds with HTTP `200` and JSON payload `{"status": "ok"}`.

## Invariants

- Every test executes in-memory against the ASGI app without requiring external network services or database state.

## Side Effects

- `None`

## Verification

- Run: `uv run ruff check` (from `apps/api/`)
- Run: `uv run pytest` (from `apps/api/`)
