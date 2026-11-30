# api (`apps/api`)

## Overview

Python/FastAPI backend workspace for the `ProjectElumia` monorepo, configured in `[pyproject.toml:project]` and managed with `uv` on Python 3.13 (`[.python-version:3.13]`). Implements the baseline ASGI service skeleton (`GET /health`) without domain logic or database persistence yet; repository-wide operational rules are defined in [../../AGENTS.md](../../AGENTS.md).

## Interface

- `[pyproject.toml:project]` — Python package manifest `api` (`version = "0.1.0"`, `requires-python = ">=3.13"`, runtime dependencies `fastapi[standard]>=0.165.0` and `pydantic-settings>=2.16.3`).
- `[pyproject.toml:build-system]` — `uv_build` backend (`uv_build>=0.13.10,<0.14.0`) packaging `src/api`.
- `[pyproject.toml:dependency-groups.dev]` — Development and verification dependencies (`httpx>=0.29.0`, `pytest>=9.2.0`, `pytest-asyncio>=1.5.0`, `ruff>=0.17.6`).
- `[pyproject.toml:tool.fastapi]` — FastAPI CLI entrypoint `entrypoint = "api.main:app"`.
- `[pyproject.toml:tool.pytest.ini_options]` — Pytest configuration (`testpaths = ["tests"]`, `asyncio_default_fixture_loop_scope = "function"`).
- `[.python-version:3.13]` — Pins local Python version to `3.13`.
- `src`: [./src/README.md](./src/README.md) — `src/` package layout containing the `api` FastAPI package (`src/api/main.py`).
- `tests`: [./tests/README.md](./tests/README.md) — Automated `pytest` suite verifying HTTP endpoints (`tests/test_health.py`).

## Invariants

- `[pyproject.toml:project.requires-python]` — Runtime requires Python `>=3.13` (matching `[.python-version:3.13]`).
- `[../../AGENTS.md]` — Python dependencies must be managed exclusively with `uv` via `pyproject.toml` and `uv.lock`; adding or upgrading libraries requires documented technical rationale and explicit human approval.
- `[../../AGENTS.md]` — Redis, dedicated asynchronous workers, and microservices are excluded from initial scope without an `Accepted` ADR; inventing unapproved endpoints or domain entities is prohibited.
- `[../../AGENTS.md]` — Mandatory input/payload validation at API boundaries (FastAPI / Pydantic) and strict prohibition against creating, exposing, logging, or committing `.env` files (except `.env.example`) or secrets.

## Side Effects

- `None` (no database connections, filesystem writes, or external network requests in the baseline scaffold).

## Verification

- Run: `uv run ruff check` (from `apps/api/`)
- Run: `uv run pytest` (from `apps/api/`)
