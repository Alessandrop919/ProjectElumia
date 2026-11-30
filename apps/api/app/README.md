# app

## Overview

Modulo applicativo HTTP del backend di `ProjectElumia` basato su FastAPI (`apps/api/app/`). Espone l'istanza ASGI principale e l'endpoint minimo di verifica dello stato del servizio.

## Interface

- `[main.py:app]` — Istanza `FastAPI(title="ProjectElumia API")` che funge da applicazione ASGI del servizio.
- `[main.py:health_check]` — Handler sincrono registrato sulla rotta HTTP `GET /health` (`@app.get("/health")`) che restituisce `{"status": "ok"}`.

## Invariants

- `None`

## Side Effects

- `None`

## Verification

- Run: `uv run ruff check` (dalla directory `apps/api/`)
- Run: `uv run pytest` (dalla directory `apps/api/`; debito tecnico aperto: non è ancora presente una directory `tests/` con casi di test configurati)
